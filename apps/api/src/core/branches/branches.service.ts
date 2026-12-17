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

/** 給其他模組使用的分校資料與設定（沒有 BranchSetting 時用預設值）。 */
export interface BranchInfo {
  id: string;
  /** 分校代碼，也是收據字軌前綴，例如 "TPE-01"。 */
  code: string;
  name: string;
  address: string | null;
  phone: string | null;
  active: boolean;
  /** 帳單預設繳費期限（天）。 */
  invoiceDueDays: number;
  /** 老師同一天跨分校上課，兩堂之間至少間隔的分鐘數。 */
  travelBufferMinutes: number;
}
const branchInclude = {
  setting: true,
  brand: { select: { id: true, name: true } },
  area: { select: { id: true, name: true, regionId: true, region: { select: { name: true } } } },
} satisfies Prisma.BranchInclude;
type BranchWithSetting = Prisma.BranchGetPayload<{ include: typeof branchInclude }>;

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

  // ───────────── 給其他模組使用 ─────────────

  /** 分校基本資料與設定；不存在時 404。可傳入目前的交易。 */
  async findInfo(
    branchId: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<BranchInfo> {
    const b = await this.find(db, branchId);
    return {
      id: b.id,
      code: b.code,
      name: b.name,
      address: b.address,
      phone: b.phone,
      active: b.active,
      ...toSettingDto(b.setting),
    };
  }

  /** 多個分校的交通緩衝分鐘數；沒有 BranchSetting 時用預設 30。不存在的分校不出現在結果中。 */
  async travelBufferMinutes(
    branchIds: string[],
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<Map<string, number>> {
    const ids = [...new Set(branchIds)];
    if (ids.length === 0) return new Map();
    const rows = await db.branch.findMany({
      where: { id: { in: ids } },
      select: { id: true, setting: { select: { travelBufferMinutes: true } } },
    });
    return new Map(
      rows.map((b) => [
        b.id,
        b.setting?.travelBufferMinutes ?? DEFAULT_SETTING.travelBufferMinutes,
      ]),
    );
  }

  // ───────────── API ─────────────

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
          brandId: dto.brandId ?? null,
          areaId: dto.areaId ?? null,
          email: dto.email ?? null,
          lineId: dto.lineId ?? null,
          setting: { create: { ...DEFAULT_SETTING, ...dto.setting } },
        },
        include: branchInclude,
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
        include: branchInclude,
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
    const branch = await db.branch.findUnique({ where: { id }, include: branchInclude });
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
    brand: b.brand,
    area: b.area
      ? {
          id: b.area.id,
          name: b.area.name,
          regionId: b.area.regionId,
          regionName: b.area.region.name,
        }
      : null,
    email: b.email,
    lineId: b.lineId,
    active: b.active,
    setting: toSettingDto(b.setting),
  };
}

function withoutSetting({
  setting: _setting,
  brand: _brand,
  area: _area,
  ...branch
}: BranchWithSetting): Branch {
  return branch;
}
