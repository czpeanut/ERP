/**
 * `@db.Date` 欄位與台北日期字串（YYYY-MM-DD）互轉。
 * Prisma 以 UTC 午夜的 Date 表示 date 欄位，所以這裡用 UTC 組合與輸出，不做時區換算。
 */
export function toDbDate(taipeiDate: string): Date {
  return new Date(`${taipeiDate}T00:00:00.000Z`);
}

export function fromDbDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}
