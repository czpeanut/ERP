import type { ReportPeriod } from '@erp/db';
import { addDays, addMonths, monthOf } from './shared';

/**
 * 回報期別，以起始日（台北日期字串）表示。
 * - 週報：起始日起每 7 天一期；去年同期 = 往前 52 週（同一個星期幾）。
 * - 月報：每月 1 日；第一期是起始日所在的月份；去年同期 = 去年同月。
 */
export interface FormPeriodRule {
  period: ReportPeriod;
  startDate: string;
}

const DAY_MS = 86_400_000;
const diffDays = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** 第一期的起始日。 */
export function firstPeriod(rule: FormPeriodRule): string {
  return rule.period === 'WEEKLY' ? rule.startDate : `${monthOf(rule.startDate)}-01`;
}

/** 包含 date 的那一期起始日；date 早於第一期時回傳 null。 */
export function periodContaining(rule: FormPeriodRule, date: string): string | null {
  const first = firstPeriod(rule);
  if (date < first) return null;
  if (rule.period === 'MONTHLY') return `${monthOf(date)}-01`;
  return addDays(first, Math.floor(diffDays(first, date) / 7) * 7);
}

export function isPeriodStart(rule: FormPeriodRule, date: string): boolean {
  return periodContaining(rule, date) === date;
}

export function shiftPeriod(rule: FormPeriodRule, periodStart: string, n: number): string {
  return rule.period === 'WEEKLY'
    ? addDays(periodStart, 7 * n)
    : `${addMonths(monthOf(periodStart), n)}-01`;
}

export function periodEnd(rule: FormPeriodRule, periodStart: string): string {
  return addDays(shiftPeriod(rule, periodStart, 1), -1);
}

export function lastYearPeriod(rule: FormPeriodRule, periodStart: string): string {
  return shiftPeriod(rule, periodStart, rule.period === 'WEEKLY' ? -52 : -12);
}

/** 到 current 為止最近 count 期（新到舊），不早於第一期。 */
export function recentPeriods(rule: FormPeriodRule, current: string, count = 12): string[] {
  const first = firstPeriod(rule);
  const out: string[] = [];
  for (let p = current, i = 0; i < count && p >= first; i++, p = shiftPeriod(rule, p, -1)) {
    out.push(p);
  }
  return out;
}
