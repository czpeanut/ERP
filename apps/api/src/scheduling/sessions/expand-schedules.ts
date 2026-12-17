import { addDays, taipeiMinuteToUtc, weekdayOf } from '../shared/dates';

/** 班級的週期上課規則（日期為台北日期字串）。 */
export interface ScheduleRule {
  id: string;
  weekday: number;
  startMinute: number;
  endMinute: number;
  teacherId: string;
  classroomId: string | null;
  effectiveFrom: string;
  effectiveTo: string | null;
}

export interface PlannedSession {
  seq: number;
  /** 台北日期。 */
  date: string;
  startsAt: Date;
  endsAt: Date;
  teacherId: string;
  classroomId: string | null;
  scheduleId: string;
}

export interface ExpandInput {
  /** 從哪一天開始排（通常是開班日）。 */
  from: string;
  /** 第一堂的堂次（重新展開剩餘課堂時大於 1）。 */
  firstSeq: number;
  /** 要排的堂數。 */
  count: number;
  schedules: readonly ScheduleRule[];
  /** 停課日（台北日期）。 */
  holidays: ReadonlySet<string>;
  /** 最多往後找幾天，避免規則永遠排不滿時無限迴圈。 */
  maxDays?: number;
}

export const DEFAULT_MAX_EXPAND_DAYS = 2 * 366;

/**
 * 依週期規則從 `from` 起展開課堂：跳過停課日並往後順延，直到排滿 `count` 堂。
 * 同一天有多條規則時依開始時刻排序，堂次 `seq` 連續。
 * 排不滿時回傳已排出的部分，由呼叫端判斷（`result.length < count`）。
 */
export function expandSchedules(input: ExpandInput): PlannedSession[] {
  const out: PlannedSession[] = [];
  const maxDays = input.maxDays ?? DEFAULT_MAX_EXPAND_DAYS;
  const rules = input.schedules
    .slice()
    .sort((a, b) => a.startMinute - b.startMinute || a.id.localeCompare(b.id));
  if (input.count <= 0 || rules.length === 0) return out;

  for (let i = 0; i < maxDays && out.length < input.count; i++) {
    const date = addDays(input.from, i);
    if (input.holidays.has(date)) continue;
    const weekday = weekdayOf(date);
    for (const r of rules) {
      if (out.length >= input.count) break;
      if (r.weekday !== weekday) continue;
      if (date < r.effectiveFrom || (r.effectiveTo !== null && date > r.effectiveTo)) continue;
      out.push({
        seq: input.firstSeq + out.length,
        date,
        startsAt: taipeiMinuteToUtc(date, r.startMinute),
        endsAt: taipeiMinuteToUtc(date, r.endMinute),
        teacherId: r.teacherId,
        classroomId: r.classroomId,
        scheduleId: r.id,
      });
    }
  }
  return out;
}
