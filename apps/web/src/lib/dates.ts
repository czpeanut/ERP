import { toTaipeiDateString } from '@erp/shared';

/** 今天的台北日期 "YYYY-MM-DD"。 */
export function todayTaipei(now: Date = new Date()): string {
  return toTaipeiDateString(now);
}

/** 台北日期加減天數（純日期運算，不受時區影響）。 */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map((x) => Number.parseInt(x, 10));
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  return utc.toISOString().slice(0, 10);
}

/** 兩個台北日期中較早的一個。 */
export function minDate(a: string, b: string): string {
  return a < b ? a : b;
}
