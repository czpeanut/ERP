import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, TeacherAvailability, TeacherAvailabilityException } from '@erp/db';
import { ErrorCode } from '@erp/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { addDays, dateOnly, daysBetween, formatDateOnly, taipeiMinuteToUtc } from '../shared/dates';
import type {
  AvailabilityExceptionDto,
  AvailabilityRuleDto,
  AvailabilitySlotDto,
  CreateAvailabilityExceptionDto,
  CreateAvailabilityRuleDto,
  UpdateAvailabilityRuleDto,
} from './availability.dto';
import { type AvailabilitySlot, expandAvailability } from './expand-availability';

/** 展開可授課時段時，一次最多查詢的天數（約一季）。 */
export const MAX_AVAILABILITY_DAYS = 93;

function invalid(message: string): BadRequestException {
  return new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, message });
}

function notFound(message: string): NotFoundException {
  return new NotFoundException({ code: ErrorCode.NOT_FOUND, message });
}

function toRuleDto(r: TeacherAvailability): AvailabilityRuleDto {
  return {
    id: r.id,
    teacherId: r.teacherId,
    branchId: r.branchId,
    weekday: r.weekday,
    startMinute: r.startMinute,
    endMinute: r.endMinute,
    effectiveFrom: formatDateOnly(r.effectiveFrom),
    effectiveTo: r.effectiveTo ? formatDateOnly(r.effectiveTo) : null,
  };
}

function toExceptionDto(e: TeacherAvailabilityException): AvailabilityExceptionDto {
  return {
    id: e.id,
    teacherId: e.teacherId,
    kind: e.kind,
    startsAt: e.startsAt.toISOString(),
    endsAt: e.endsAt.toISOString(),
    reason: e.reason,
  };
}

function assertRuleShape(r: {
  startMinute: number;
  endMinute: number;
  effectiveFrom: string;
  effectiveTo: string | null;
}): void {
  if (r.startMinute >= r.endMinute) throw invalid('開始時刻必須早於結束時刻');
  if (r.effectiveTo !== null && r.effectiveTo < r.effectiveFrom) {
    throw invalid('生效結束日不可早於生效開始日');
  }
}

export function assertDateRange(from: string, to: string, maxDays: number): void {
  if (to < from) throw invalid('結束日期不可早於開始日期');
  if (daysBetween(from, to) + 1 > maxDays) throw invalid(`查詢期間最多 ${maxDays} 天`);
}

/**
 * 老師可授課時段：每週固定時段（TeacherAvailability）與特定日期例外（TeacherAvailabilityException）。
 * 權限判斷在 controller，這裡只處理資料。
 */
@Injectable()
export class AvailabilityService {
  constructor(private readonly prisma: PrismaService) {}

  // ───────────── 每週固定時段 ─────────────

  async listRules(teacherId: string): Promise<AvailabilityRuleDto[]> {
    const rules = await this.prisma.teacherAvailability.findMany({
      where: { teacherId },
      orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }, { effectiveFrom: 'asc' }],
    });
    return rules.map(toRuleDto);
  }

  // TODO(#6)：AuditService 合併後，寫入操作改在交易內記錄稽核日誌。
  async createRule(
    teacherId: string,
    currentBranchId: string,
    dto: CreateAvailabilityRuleDto,
  ): Promise<AvailabilityRuleDto> {
    const effectiveTo = dto.effectiveTo ?? null;
    assertRuleShape({ ...dto, effectiveTo });
    const rule = await this.prisma.teacherAvailability.create({
      data: {
        teacherId,
        branchId: dto.currentBranchOnly ? currentBranchId : null,
        weekday: dto.weekday,
        startMinute: dto.startMinute,
        endMinute: dto.endMinute,
        effectiveFrom: dateOnly(dto.effectiveFrom),
        effectiveTo: effectiveTo === null ? null : dateOnly(effectiveTo),
      },
    });
    return toRuleDto(rule);
  }

  async updateRule(
    teacherId: string,
    ruleId: string,
    currentBranchId: string,
    dto: UpdateAvailabilityRuleDto,
  ): Promise<AvailabilityRuleDto> {
    const existing = await this.prisma.teacherAvailability.findFirst({
      where: { id: ruleId, teacherId },
    });
    if (!existing) throw notFound('找不到這個可授課時段');
    const current = toRuleDto(existing);
    const next = {
      weekday: dto.weekday ?? current.weekday,
      startMinute: dto.startMinute ?? current.startMinute,
      endMinute: dto.endMinute ?? current.endMinute,
      effectiveFrom: dto.effectiveFrom ?? current.effectiveFrom,
      effectiveTo: dto.effectiveTo === undefined ? current.effectiveTo : dto.effectiveTo,
    };
    assertRuleShape(next);
    const branchId =
      dto.currentBranchOnly === undefined
        ? current.branchId
        : dto.currentBranchOnly
          ? currentBranchId
          : null;
    const rule = await this.prisma.teacherAvailability.update({
      where: { id: ruleId },
      data: {
        branchId,
        weekday: next.weekday,
        startMinute: next.startMinute,
        endMinute: next.endMinute,
        effectiveFrom: dateOnly(next.effectiveFrom),
        effectiveTo: next.effectiveTo === null ? null : dateOnly(next.effectiveTo),
      },
    });
    return toRuleDto(rule);
  }

  async deleteRule(teacherId: string, ruleId: string): Promise<void> {
    const { count } = await this.prisma.teacherAvailability.deleteMany({
      where: { id: ruleId, teacherId },
    });
    if (count === 0) throw notFound('找不到這個可授課時段');
  }

  // ───────────── 特定日期例外 ─────────────

  async listExceptions(
    teacherId: string,
    range: { from?: string; to?: string },
  ): Promise<AvailabilityExceptionDto[]> {
    const where: Prisma.TeacherAvailabilityExceptionWhereInput = { teacherId };
    if (range.from) where.endsAt = { gt: taipeiMinuteToUtc(range.from, 0) };
    if (range.to) where.startsAt = { lt: taipeiMinuteToUtc(addDays(range.to, 1), 0) };
    const list = await this.prisma.teacherAvailabilityException.findMany({
      where,
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });
    return list.map(toExceptionDto);
  }

  async createException(
    teacherId: string,
    dto: CreateAvailabilityExceptionDto,
  ): Promise<AvailabilityExceptionDto> {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    if (!(startsAt.getTime() < endsAt.getTime())) throw invalid('開始時間必須早於結束時間');
    const created = await this.prisma.teacherAvailabilityException.create({
      data: { teacherId, kind: dto.kind, startsAt, endsAt, reason: dto.reason ?? null },
    });
    return toExceptionDto(created);
  }

  async deleteException(teacherId: string, exceptionId: string): Promise<void> {
    const { count } = await this.prisma.teacherAvailabilityException.deleteMany({
      where: { id: exceptionId, teacherId },
    });
    if (count === 0) throw notFound('找不到這個例外時段');
  }

  // ───────────── 展開 ─────────────

  /**
   * 老師在 [from, to]（台北日期，含兩端）之間的實際可授課時段。
   * 排課衝突檢查也用這個方法判斷課堂是否超出可授課時段。
   */
  async getSlots(teacherId: string, from: string, to: string): Promise<AvailabilitySlot[]> {
    const [rules, exceptions] = await Promise.all([
      this.prisma.teacherAvailability.findMany({
        where: {
          teacherId,
          effectiveFrom: { lte: dateOnly(to) },
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: dateOnly(from) } }],
        },
      }),
      this.prisma.teacherAvailabilityException.findMany({
        where: {
          teacherId,
          endsAt: { gt: taipeiMinuteToUtc(from, 0) },
          startsAt: { lt: taipeiMinuteToUtc(addDays(to, 1), 0) },
        },
      }),
    ]);
    return expandAvailability(rules.map(toRuleDto), exceptions, from, to);
  }

  async expand(teacherId: string, from: string, to: string): Promise<AvailabilitySlotDto[]> {
    assertDateRange(from, to, MAX_AVAILABILITY_DAYS);
    const slots = await this.getSlots(teacherId, from, to);
    return slots.map((s) => ({
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt.toISOString(),
      branchId: s.branchId,
    }));
  }
}
