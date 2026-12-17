import { toTaipeiDateString } from '@erp/shared';

/** 今天的台北日期（YYYY-MM-DD）。 */
export const taipeiToday = (): string => toTaipeiDateString(new Date());

/** 台北日期加減天數。 */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 台北日期是星期幾（0 = 星期日）。 */
export const weekdayOf = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay();
