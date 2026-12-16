import { Injectable } from '@nestjs/common';
import type { Branch, BranchSetting, Prisma } from '@erp/db';
import { type Page, pageArgs, toPage } from '../../common/http/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { notFound } from '../shared/not-found';
import type {
  BranchDto,
  BranchListQueryDto,
  BranchSettingDto,
  BranchSummaryDto,
  CreateBranchDto,
  CurrentBranchDto,
  UpdateBranchDto,
  UpdateBranchSettingDto,
} from './branches.dto';

/** 分校沒有 BranchSetting 時使用的預設值（與 schema.prisma 的 @default 一致）。 */
const DEFAULT_SETTING: BranchSettingDto = { travelBufferMinutes: 30, invoiceDueDays: 7 };

const summary = { id: true, code: true, name: true, county: true } as const;
type BranchWithSetting = Branch & { setting: BranchSetting | null };

/**
 * 分校與分校設定。新增、編輯、停用限總部；分校主任可修改自己分校的設定。
 * 停用的分校由 AccessGuard 擋下，無法再被選為操作分校。
 */
@Injectable()
export class BranchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: BranchListQueryDto): Promise<Page<BranchSummaryDto>> {
    const where: Prisma.BranchWhereInput = {
      ...(query.active ? { active: true } : {}),
      ...(query.q
        ? {
            OR: [
              { code: { contains: query.q, mode: 'insensitive' } },
              { name: { contains: query.q } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.branch.findMany({
        where,
        select: summary,
        orderBy: { code: 'asc' },
        ...pageArgs(query),
      }),
      this.prisma.branch.count({ where }),
    ]);
    return toPage(items, total, query);
  }

  /** 使用者可進入的啟用中分校；branchIds 為 null 表示全部（總部）。 */
  mine(branchIds: string[] | null): Promise<BranchSummaryDto[]> {
    return this.prisma.branch.findMany({
      where: { active: true, ...(branchIds ? { id: { in: branchIds } } : {}) },
      select: summary,
      orderBy: { code: 'asc' },
    });
  }

  async current(branchId: string): Promise<CurrentBranchDto> {
    const branch = await this.find(this.prisma, branchId);
    return {
      id: branch.id,
      code: branch.code,
      name: branch.name,
      county: branch.county,
      ...toSettingDto(branch.setting),
    };
  }

  async get(id: string): Promise<BranchDto> {
    return toBranchDto(await this.find(this.prisma, id));
  }

  create(dto: CreateBranchDto): Promise<BranchDto> {
    return this.prisma.$transaction(async (tx) => {
      const branch = await tx.branch.create({
        data: {
          code: dto.code,
          name: dto.name,
          county: dto.county,
          address: dto.address ?? null,
          phone: dto.phone ?? null,
          setting: { create: { ...DEFAULT_SETTING, ...dto.setting } },
        },
        include: { setting: true },
      });
      await this.audit.record(
        {
          action: 'create',
          entity: 'branches',
          entityId: branch.id,
          after: branch,
          branchId: branch.id,
        },
        tx,
      );
      return toBranchDto(branch);
    });
  }

  update(id: string, dto: UpdateBranchDto): Promise<BranchDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.find(tx, id);
      const after = await tx.branch.update({
        where: { id },
        data: dto,
        include: { setting: true },
      });
      await this.audit.record(
        {
          action: dto.active === false && before.active ? 'deactivate' : 'update',
          entity: 'branches',
          entityId: id,
          before: withoutSetting(before),
          after: withoutSetting(after),
          branchId: id,
        },
        tx,
      );
      return toBranchDto(after);
    });
  }

  /** 停用分校：資料保留，但無法再被選為操作分校。 */
  deactivate(id: string): Promise<BranchDto> {
    return this.update(id, { active: false });
  }

  updateSetting(branchId: string, dto: UpdateBranchSettingDto): Promise<BranchSettingDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.branchSetting.findUnique({ where: { branchId } });
      const after = await tx.branchSetting.upsert({
        where: { branchId },
        create: { branchId, ...DEFAULT_SETTING, ...dto },
        update: dto,
      });
      await this.audit.record(
        {
          action: 'update',
          entity: 'branch_settings',
          entityId: branchId,
          before: before ?? undefined,
          after,
          branchId,
        },
        tx,
      );
      return toSettingDto(after);
    });
  }

  private async find(db: Prisma.TransactionClient, id: string): Promise<BranchWithSetting> {
    const branch = await db.branch.findUnique({ where: { id }, include: { setting: true } });
    if (!branch) throw notFound('找不到這個分校');
    return branch;
  }
}

function toSettingDto(s: BranchSetting | null): BranchSettingDto {
  return s
    ? { travelBufferMinutes: s.travelBufferMinutes, invoiceDueDays: s.invoiceDueDays }
    : { ...DEFAULT_SETTING };
}

function toBranchDto(b: BranchWithSetting): BranchDto {
  return {
    id: b.id,
    code: b.code,
    name: b.name,
    county: b.county,
    address: b.address,
    phone: b.phone,
    active: b.active,
    setting: toSettingDto(b.setting),
  };
}

function withoutSetting({ setting: _setting, ...branch }: BranchWithSetting): Branch {
  return branch;
}
