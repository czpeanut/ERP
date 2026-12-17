import { Injectable, NotFoundException } from '@nestjs/common';
import { ClassStatus, FeeItemKind, type Prisma } from '@erp/db';
import { sumTwd } from '@erp/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { ClassesService, type ClassInfo } from '../../core/classes.service';
import { conflict, notFound } from '../shared/errors';
import { lockKey } from '../shared/locks';
import type {
  CreateFeePlanDto,
  FeePlanDto,
  FeePlanItemInputDto,
  UpdateFeePlanDto,
} from './fee-plans.dto';

/** 項目依種類（學費、教材費、報名費、雜費）再依名稱排序。 */
const withItems = {
  items: { orderBy: [{ kind: 'asc' }, { name: 'asc' }] },
} satisfies Prisma.FeePlanInclude;
type FeePlanWithItems = Prisma.FeePlanGetPayload<{ include: typeof withItems }>;

/** 給開帳單使用的收費方案（#13）。 */
export interface FeePlanForInvoice {
  id: string;
  name: string;
  items: { id: string; kind: FeeItemKind; name: string; amount: number; prorate: boolean }[];
}

/**
 * 收費方案（按期）。方案屬於班級，班級屬於分校；分校範圍一律透過
 * `ClassesService.findInBranch` 確認，不直接查詢班級資料表。
 *
 * 規則：
 * - 每班恰有一個預設方案（報名時自動開帳單用）。第一個方案一律為預設；預設方案不可刪除，需先把別的方案設為預設。
 * - 已被帳單使用的方案不可刪除、不可修改項目，只能新增新方案（改名稱、切換預設不影響已開帳單）。
 * - 已結業（CLOSED）的班級不可再異動方案。
 * - 同一班的方案異動以 advisory lock 依序處理；資料庫另有 partial unique index
 *   `fee_plans_one_default_per_class` 保證每班最多一個預設方案。
 */
@Injectable()
export class FeePlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly classes: ClassesService,
    private readonly audit: AuditService,
  ) {}

  // ───────────── 給帳務模組其他功能使用 ─────────────

  /** 班級的預設方案；沒有時回傳 null。可傳入目前的交易。 */
  async findDefault(
    classId: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<FeePlanForInvoice | null> {
    const plan = await db.feePlan.findFirst({
      where: { classId, isDefault: true },
      include: withItems,
    });
    if (!plan) return null;
    return {
      id: plan.id,
      name: plan.name,
      items: plan.items.map((i) => ({
        id: i.id,
        kind: i.kind,
        name: i.name,
        amount: i.amount,
        prorate: i.prorate,
      })),
    };
  }

  // ───────────── API ─────────────

  async listByClass(branchId: string, classId: string): Promise<FeePlanDto[]> {
    await this.classes.findInBranch(branchId, classId);
    const plans = await this.prisma.feePlan.findMany({
      where: { classId },
      include: withItems,
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
    const used = await this.plansInUse(
      this.prisma,
      plans.map((p) => p.id),
    );
    return plans.map((p) => toDto(p, used.has(p.id)));
  }

  async get(branchId: string, id: string): Promise<FeePlanDto> {
    const plan = await this.find(this.prisma, branchId, id);
    return toDto(plan, await this.isInUse(this.prisma, plan.id));
  }

  create(branchId: string, classId: string, dto: CreateFeePlanDto): Promise<FeePlanDto> {
    return this.prisma.$transaction(async (tx) => {
      assertEditable(await this.classes.findInBranch(branchId, classId, tx));
      await lockKey(tx, classLockKey(classId));

      const existing = await tx.feePlan.count({ where: { classId } });
      const isDefault = existing === 0 || dto.isDefault === true;
      if (isDefault) await this.clearDefault(tx, classId);

      const plan = await tx.feePlan.create({
        data: {
          classId,
          name: dto.name,
          isDefault,
          items: { create: dto.items.map(toItemData) },
        },
        include: withItems,
      });
      const result = toDto(plan, false);
      await this.audit.record(
        { action: 'create', entity: 'fee_plans', entityId: plan.id, after: auditView(result) },
        tx,
      );
      return result;
    });
  }

  update(branchId: string, id: string, dto: UpdateFeePlanDto): Promise<FeePlanDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.find(tx, branchId, id);
      assertEditable(await this.classes.findInBranch(branchId, before.classId, tx));
      await lockKey(tx, classLockKey(before.classId));
      const locked = await this.isInUse(tx, id);

      if (dto.items !== undefined) {
        if (locked) {
          throw conflict('這個收費方案已被帳單使用，不能修改項目；請新增一個方案', {
            feePlanId: id,
          });
        }
        await tx.feePlanItem.deleteMany({ where: { feePlanId: id } });
        await tx.feePlanItem.createMany({
          data: dto.items.map((i) => ({ feePlanId: id, ...toItemData(i) })),
        });
      }
      if (dto.name !== undefined) {
        await tx.feePlan.update({ where: { id }, data: { name: dto.name } });
      }

      const after = await this.find(tx, branchId, id);
      const result = toDto(after, locked);
      await this.audit.record(
        {
          action: 'update',
          entity: 'fee_plans',
          entityId: id,
          before: auditView(toDto(before, locked)),
          after: auditView(result),
        },
        tx,
      );
      return result;
    });
  }

  /** 設為班級的預設方案（原預設方案改為非預設）。 */
  setDefault(branchId: string, id: string): Promise<FeePlanDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.find(tx, branchId, id);
      assertEditable(await this.classes.findInBranch(branchId, before.classId, tx));
      await lockKey(tx, classLockKey(before.classId));

      const previous = await tx.feePlan.findFirst({
        where: { classId: before.classId, isDefault: true },
        select: { id: true },
      });
      if (previous?.id !== id) {
        await this.clearDefault(tx, before.classId);
        await tx.feePlan.update({ where: { id }, data: { isDefault: true } });
        await this.audit.record(
          {
            action: 'set-default',
            entity: 'fee_plans',
            entityId: id,
            before: { defaultFeePlanId: previous?.id ?? null },
            after: { defaultFeePlanId: id },
          },
          tx,
        );
      }
      const after = await this.find(tx, branchId, id);
      return toDto(after, await this.isInUse(tx, id));
    });
  }

  /** 刪除未被帳單使用、且不是預設的方案。 */
  remove(branchId: string, id: string): Promise<void> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.find(tx, branchId, id);
      assertEditable(await this.classes.findInBranch(branchId, before.classId, tx));
      await lockKey(tx, classLockKey(before.classId));

      // 鎖定後重新讀取：等待鎖的期間可能已被設為預設
      const current = await this.find(tx, branchId, id);
      if (current.isDefault) {
        throw conflict('不能刪除預設方案；請先把其他方案設為預設', { feePlanId: id });
      }
      const locked = await this.isInUse(tx, id);
      if (locked) {
        throw conflict('這個收費方案已被帳單使用，不能刪除', { feePlanId: id });
      }
      await tx.feePlanItem.deleteMany({ where: { feePlanId: id } });
      await tx.feePlan.delete({ where: { id } });
      await this.audit.record(
        {
          action: 'delete',
          entity: 'fee_plans',
          entityId: id,
          before: auditView(toDto(current, locked)),
        },
        tx,
      );
    });
  }

  // ───────────── 內部 ─────────────

  /** 讀取方案並確認它的班級屬於目前分校；不是的話一律回 404（不透露其他分校的資料）。 */
  private async find(
    db: Prisma.TransactionClient,
    branchId: string,
    id: string,
  ): Promise<FeePlanWithItems> {
    const plan = await db.feePlan.findUnique({ where: { id }, include: withItems });
    if (!plan) throw notFound('找不到這個收費方案');
    try {
      await this.classes.findInBranch(branchId, plan.classId, db);
    } catch (err) {
      if (err instanceof NotFoundException) throw notFound('找不到這個收費方案');
      throw err;
    }
    return plan;
  }

  private async clearDefault(tx: Prisma.TransactionClient, classId: string) {
    await tx.feePlan.updateMany({
      where: { classId, isDefault: true },
      data: { isDefault: false },
    });
  }

  /** 方案是否已被帳單使用（帳單的 `feePlanId` 指向它）。 */
  private async isInUse(db: Prisma.TransactionClient, feePlanId: string): Promise<boolean> {
    return (await db.invoice.count({ where: { feePlanId } })) > 0;
  }

  /** 這些方案中已被帳單使用的。 */
  private async plansInUse(db: Prisma.TransactionClient, ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows = await db.invoice.groupBy({
      by: ['feePlanId'],
      where: { feePlanId: { in: ids } },
    });
    return new Set(rows.map((r) => r.feePlanId).filter((id): id is string => id !== null));
  }
}

function classLockKey(classId: string): string {
  return `fee_plans:${classId}`;
}

function assertEditable(klass: ClassInfo) {
  if (klass.status === ClassStatus.CLOSED) {
    throw conflict('班級已結業，不能異動收費方案', { classId: klass.id });
  }
}

/** 未指定 prorate 時：學費按比例，其他（教材費、報名費、雜費）收全額。 */
function toItemData(i: FeePlanItemInputDto) {
  return {
    kind: i.kind,
    name: i.name,
    amount: i.amount,
    prorate: i.prorate ?? i.kind === FeeItemKind.TUITION,
  };
}

function toDto(p: FeePlanWithItems, locked: boolean): FeePlanDto {
  return {
    id: p.id,
    classId: p.classId,
    name: p.name,
    isDefault: p.isDefault,
    totalAmount: sumTwd(p.items.map((i) => i.amount)),
    locked,
    items: p.items.map((i) => ({
      id: i.id,
      kind: i.kind,
      name: i.name,
      amount: i.amount,
      prorate: i.prorate,
    })),
    createdAt: p.createdAt.toISOString(),
  };
}

/** 稽核日誌用：不含 locked（這是推導出來的狀態）。 */
function auditView({ locked: _locked, ...rest }: FeePlanDto) {
  return rest;
}
