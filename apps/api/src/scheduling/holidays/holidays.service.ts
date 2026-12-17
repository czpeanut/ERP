import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import type { Holiday, Prisma } from '@erp/db';
import { ErrorCode } from '@erp/shared';
import { AuditService } from '../../core/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { dateOnly, daysBetween, formatDateOnly } from '../shared/dates';
import { invalid, notFound } from '../shared/errors';
import type { CreateHolidayDto, HolidayDto } from './holidays.dto';

const MAX_LIST_DAYS = 366 * 2;

function toDto(h: Holiday): HolidayDto {
  return { id: h.id, date: formatDateOnly(h.date), name: h.name, branchId: h.branchId };
}

/** 分校可見的停課日：總部設定的全分校停課日 + 分校自己的停課日。 */
function visibleTo(branchId: string): Prisma.HolidayWhereInput {
  return { OR: [{ branchId: null }, { branchId }] };
}

/**
 * 國定假日與停課日。總部設定的（branchId = null）適用所有分校；分校可另外設定自己的停課日。
 * 課堂展開時跳過這些日期並往後順延。
 */
@Injectable()
export class HolidaysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(branchId: string, from: string, to: string): Promise<HolidayDto[]> {
    if (to < from) throw invalid('結束日期不可早於開始日期');
    if (daysBetween(from, to) + 1 > MAX_LIST_DAYS) throw invalid('查詢期間最多兩年');
    const list = await this.prisma.holiday.findMany({
      where: { ...visibleTo(branchId), date: { gte: dateOnly(from), lte: dateOnly(to) } },
      orderBy: [{ date: 'asc' }, { id: 'asc' }],
    });
    return list.map(toDto);
  }

  /** 分校在 [from, to] 之間的停課日（台北日期），給課堂展開使用。 */
  async dates(
    branchId: string,
    from: string,
    to: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<Set<string>> {
    const list = await db.holiday.findMany({
      where: { ...visibleTo(branchId), date: { gte: dateOnly(from), lte: dateOnly(to) } },
      select: { date: true },
    });
    return new Set(list.map((h) => formatDateOnly(h.date)));
  }

  async create(branchId: string, isHq: boolean, dto: CreateHolidayDto): Promise<HolidayDto> {
    if (dto.allBranches && !isHq) {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: '全分校的停課日只有總部可以設定',
      });
    }
    const target = dto.allBranches ? null : branchId;
    return this.prisma.$transaction(async (tx) => {
      const dup = await tx.holiday.findFirst({
        where: { date: dateOnly(dto.date), branchId: target },
      });
      if (dup) {
        throw new ConflictException({
          code: ErrorCode.DUPLICATE,
          message: '這一天已經設定為停課日',
          details: { holidayId: dup.id },
        });
      }
      const created = toDto(
        await tx.holiday.create({
          data: { date: dateOnly(dto.date), name: dto.name, branchId: target },
        }),
      );
      await this.audit.record(
        { action: 'create', entity: 'holidays', entityId: created.id, after: created },
        tx,
      );
      return created;
    });
  }

  /** 分校只能刪除自己的停課日；全分校的停課日只有總部可以刪除。 */
  async remove(branchId: string, isHq: boolean, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const h = await tx.holiday.findFirst({ where: { id, ...visibleTo(branchId) } });
      if (!h) throw notFound('找不到這個停課日');
      if (h.branchId === null && !isHq) {
        throw new ForbiddenException({
          code: ErrorCode.FORBIDDEN,
          message: '全分校的停課日只有總部可以刪除',
        });
      }
      await tx.holiday.delete({ where: { id } });
      await this.audit.record(
        { action: 'delete', entity: 'holidays', entityId: id, before: toDto(h) },
        tx,
      );
    });
  }
}
