/**
 * `@db.Date` 欄位與台北日期字串（YYYY-MM-DD）互轉，以及日期加減。
 * Prisma 以 UTC 午夜的 Date 表示 date 欄位，所以這裡用 UTC 組合與輸出，不做時區換算。
 * 「現在是台北的哪一天」請用 `@erp/shared` 的 `toTaipeiDateString`。
 */
export function toDbDate(taipeiDate: string): Date {
  return new Date(`${taipeiDate}T00:00:00.000Z`);
}

export function fromDbDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** 台北日期加減天數，例如 addDays('2027-01-30', 3) → '2027-02-02'。 */
export function addDays(taipeiDate: string, days: number): string {
  const d = toDbDate(taipeiDate);
  d.setUTCDate(d.getUTCDate() + days);
  return fromDbDate(d);
}

/** 台北日期 [from, to] 轉成 timestamptz 查詢範圍 [from 00:00, to+1 00:00)（台北時間）。 */
export function taipeiDayRange(from?: string, to?: string): { gte?: Date; lt?: Date } {
  return {
    ...(from ? { gte: new Date(`${from}T00:00:00+08:00`) } : {}),
    ...(to ? { lt: new Date(`${addDays(to, 1)}T00:00:00+08:00`) } : {}),
  };
}
