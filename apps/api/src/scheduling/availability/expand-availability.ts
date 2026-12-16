import type { TimeRange } from '@erp/shared';
import { addDays, eachDate, taipeiMinuteToUtc, weekdayOf } from '../shared/dates';
import { clipRanges, coveredBy, mergeRanges, subtractRanges } from '../shared/intervals';

/** 每週固定可授課時段（日期為台北日期字串）。 */
export interface WeeklyRule {
  weekday: number;
  startMinute: number;
  endMinute: number;
  /** null 表示任何分校皆可。 */
  branchId: string | null;
  effectiveFrom: string;
  effectiveTo: string | null;
}

export interface AvailabilityExceptionInput {
  kind: 'UNAVAILABLE' | 'EXTRA';
  startsAt: Date;
  endsAt: Date;
}

/** 展開後的實際可授課時段，半開區間 [startsAt, endsAt)。 */
export interface AvailabilitySlot {
  startsAt: Date;
  endsAt: Date;
  /** null 表示任何分校皆可。 */
  branchId: string | null;
}

/**
 * 把每週規則與例外展開成 [from, to]（台北日期，含兩端）之間的實際可授課時段。
 *
 * - 每週規則依台北日期的星期幾與生效期間展開。
 * - EXTRA 例外加開的時段適用任何分校。
 * - UNAVAILABLE 例外從所有分校的時段扣除。
 * - 同一分校（或同為「任何分校」）的時段重疊或接續時合併。
 */
export function expandAvailability(
  rules: readonly WeeklyRule[],
  exceptions: readonly AvailabilityExceptionInput[],
  from: string,
  to: string,
): AvailabilitySlot[] {
  const window: TimeRange = {
    start: taipeiMinuteToUtc(from, 0),
    end: taipeiMinuteToUtc(addDays(to, 1), 0),
  };

  const byBranch = new Map<string | null, TimeRange[]>();
  const push = (branchId: string | null, r: TimeRange) => {
    const list = byBranch.get(branchId) ?? [];
    list.push(r);
    byBranch.set(branchId, list);
  };

  for (const date of eachDate(from, to)) {
    const weekday = weekdayOf(date);
    for (const rule of rules) {
      if (rule.weekday !== weekday) continue;
      if (date < rule.effectiveFrom) continue;
      if (rule.effectiveTo !== null && date > rule.effectiveTo) continue;
      push(rule.branchId, {
        start: taipeiMinuteToUtc(date, rule.startMinute),
        end: taipeiMinuteToUtc(date, rule.endMinute),
      });
    }
  }

  const ranges = (kind: AvailabilityExceptionInput['kind']) =>
    clipRanges(
      exceptions.filter((e) => e.kind === kind).map((e) => ({ start: e.startsAt, end: e.endsAt })),
      window,
    );
  for (const r of ranges('EXTRA')) push(null, r);
  const blocked = ranges('UNAVAILABLE');

  const slots: AvailabilitySlot[] = [];
  for (const [branchId, list] of byBranch) {
    for (const r of subtractRanges(list, blocked)) {
      slots.push({ startsAt: r.start, endsAt: r.end, branchId });
    }
  }
  return slots.sort(
    (a, b) =>
      a.startsAt.getTime() - b.startsAt.getTime() ||
      (a.branchId ?? '').localeCompare(b.branchId ?? ''),
  );
}

/** 時段是否完全落在老師在該分校可授課的時間內（「任何分校」的時段也算）。 */
export function isWithinAvailability(
  slots: readonly AvailabilitySlot[],
  target: TimeRange,
  branchId: string,
): boolean {
  const usable = slots
    .filter((s) => s.branchId === null || s.branchId === branchId)
    .map((s) => ({ start: s.startsAt, end: s.endsAt }));
  return coveredBy(target, mergeRanges(usable));
}
