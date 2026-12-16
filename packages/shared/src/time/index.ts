/**
 * 時間工具。
 *
 * 規則：資料庫一律存 UTC（timestamptz），顯示與「哪一天」的判斷用台北時間。
 * 台灣自 1979 年起不實施日光節約時間，固定 UTC+8，因此直接用固定位移。
 */

export const TAIPEI_TZ = 'Asia/Taipei';
const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;

/** 半開區間 [start, end)。 */
export interface TimeRange {
  start: Date;
  end: Date;
}

export function assertValidRange(r: TimeRange): void {
  if (!(r.start.getTime() < r.end.getTime())) {
    throw new RangeError('時段的開始時間必須早於結束時間');
  }
}

/** 兩個半開區間是否重疊（剛好接續，例如 10:00 結束、10:00 開始，不算重疊）。 */
export function rangesOverlap(a: TimeRange, b: TimeRange): boolean {
  return a.start.getTime() < b.end.getTime() && b.start.getTime() < a.end.getTime();
}

/**
 * 兩堂課之間是否少於指定的緩衝分鐘數（含重疊）。
 * 用於老師同一天跨分校上課的交通時間檢查。
 */
export function violatesBuffer(a: TimeRange, b: TimeRange, bufferMinutes: number): boolean {
  const buf = bufferMinutes * 60 * 1000;
  return a.start.getTime() < b.end.getTime() + buf && b.start.getTime() < a.end.getTime() + buf;
}

/** 台北時間的日期字串 YYYY-MM-DD。 */
export function toTaipeiDateString(d: Date): string {
  return new Date(d.getTime() + TAIPEI_OFFSET_MS).toISOString().slice(0, 10);
}

/** 由台北時間的日期與時刻（HH:mm）組出 UTC 的 Date。 */
export function fromTaipeiLocal(date: string, time: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) {
    throw new RangeError(`日期或時刻格式錯誤：${date} ${time}`);
  }
  return new Date(`${date}T${time}:00+08:00`);
}

/** 台北時間的星期幾，0 = 星期日 … 6 = 星期六。 */
export function taipeiWeekday(d: Date): number {
  return new Date(d.getTime() + TAIPEI_OFFSET_MS).getUTCDay();
}
