/**
 * 排課模組內部用的日期工具，補充 `@erp/shared` 的時間工具。
 *
 * - 「日期」是台北日期字串 `YYYY-MM-DD`；資料庫的 `@db.Date` 欄位以 UTC 午夜的 Date 表示。
 * - 「時刻」是台北時間午夜起算的分鐘數（0–1440）。
 * 台灣固定 UTC+8、無日光節約時間，因此直接用固定位移。
 */
const DAY_MS = 24 * 60 * 60 * 1000;
const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;

/** 台北日期字串 → 資料庫 `@db.Date` 欄位用的 Date。 */
export function dateOnly(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

/** 資料庫 `@db.Date` 欄位的 Date → 台北日期字串。 */
export function formatDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** 台北日期加減天數。 */
export function addDays(date: string, days: number): string {
  return formatDateOnly(new Date(dateOnly(date).getTime() + days * DAY_MS));
}

/** 台北日期的星期幾，0 = 星期日 … 6 = 星期六。 */
export function weekdayOf(date: string): number {
  return dateOnly(date).getUTCDay();
}

/** 兩個台北日期相差的天數（to − from）。 */
export function daysBetween(from: string, to: string): number {
  return Math.round((dateOnly(to).getTime() - dateOnly(from).getTime()) / DAY_MS);
}

/** 台北日期當天、午夜起算 `minute` 分鐘的時間點（UTC）。`minute = 1440` 為隔天午夜。 */
export function taipeiMinuteToUtc(date: string, minute: number): Date {
  return new Date(dateOnly(date).getTime() - TAIPEI_OFFSET_MS + minute * 60_000);
}

/** 時間點換算成台北日期與當天午夜起算的分鐘數。 */
export function utcToTaipeiMinute(d: Date): { date: string; minute: number } {
  const local = d.getTime() + TAIPEI_OFFSET_MS;
  const date = new Date(local).toISOString().slice(0, 10);
  const minute = Math.floor((local - dateOnly(date).getTime()) / 60_000);
  return { date, minute };
}

/** 從 from 到 to（含）的每一個台北日期。 */
export function* eachDate(from: string, to: string): Generator<string> {
  for (let d = from; d <= to; d = addDays(d, 1)) yield d;
}
