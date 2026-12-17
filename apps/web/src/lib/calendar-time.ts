import { formatMinuteOfDay } from './format';

/**
 * FullCalendar 與台北時間的轉換。
 *
 * 使用者的電腦不一定設在台北時區，所以 FullCalendar 一律用 `timeZone="UTC"`，
 * 並把時間點「平移 8 小時」：日曆上看到的 UTC 時刻就是台北的牆上時間。
 * 台灣沒有日光節約時間，固定 UTC+8，平移不會出錯。
 */
const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;

/** API 的時間點（ISO，UTC）→ 日曆用的 Date（UTC 時刻 = 台北牆上時間） */
export function isoToCalendar(iso: string): Date {
  return new Date(Date.parse(iso) + TAIPEI_OFFSET_MS);
}

/** 日曆上的 Date → API 的時間點（ISO，UTC） */
export function calendarToIso(d: Date): string {
  return new Date(d.getTime() - TAIPEI_OFFSET_MS).toISOString();
}

/** 台北日期＋分鐘數 → ISO 時間點 */
export function taipeiToIso(date: string, minute: number): string {
  const [y, m, d] = date.split('-').map((x) => Number.parseInt(x, 10));
  return new Date(Date.UTC(y, m - 1, d, 0, minute) - TAIPEI_OFFSET_MS).toISOString();
}

/** ISO 時間點 → 台北日期與分鐘數 */
export function isoToTaipei(iso: string): { date: string; minute: number } {
  const t = isoToCalendar(iso);
  return {
    date: t.toISOString().slice(0, 10),
    minute: t.getUTCHours() * 60 + t.getUTCMinutes(),
  };
}

// ---- 每週固定時段（星期幾＋分鐘數）在日曆上的表示 ----

/**
 * 參考週：2023-01-02（星期一）到 2023-01-08（星期日），與日曆「星期一開始」一致。
 * 星期一～六（1～6）畫在 1 月 (1 + w) 日，星期日（0）畫在 1 月 8 日。
 */
export const REFERENCE_WEEK_START = '2023-01-02';

export function weeklySlotToCalendar(weekday: number, startMinute: number, endMinute: number) {
  const day = Date.UTC(2023, 0, weekday === 0 ? 8 : 1 + weekday);
  return {
    start: new Date(day + startMinute * 60 * 1000),
    end: new Date(day + endMinute * 60 * 1000),
  };
}

/** 日曆上拖拉出的範圍 → 星期幾與分鐘數。結束在隔天 00:00 時視為 1440。跨日回傳 null。 */
export function calendarToWeeklySlot(
  start: Date,
  end: Date,
): { weekday: number; startMinute: number; endMinute: number } | null {
  const weekday = start.getUTCDay();
  const startMinute = start.getUTCHours() * 60 + start.getUTCMinutes();
  const sameDay = start.toISOString().slice(0, 10) === end.toISOString().slice(0, 10);
  const endsAtMidnight =
    end.getTime() - start.getTime() <= 24 * 60 * 60 * 1000 &&
    end.getUTCHours() === 0 &&
    end.getUTCMinutes() === 0 &&
    !sameDay;
  if (!sameDay && !endsAtMidnight) return null;
  const endMinute = endsAtMidnight ? 1440 : end.getUTCHours() * 60 + end.getUTCMinutes();
  return { weekday, startMinute, endMinute };
}

// ---- <input type="time"> ----

export function minuteToTimeInput(minute: number): string {
  return minute >= 1440 ? '24:00' : formatMinuteOfDay(minute);
}

/** "19:30" → 1170；格式錯誤回傳 null */
export function timeInputToMinute(value: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const h = Number.parseInt(m[1], 10);
  const min = Number.parseInt(m[2], 10);
  if (h > 24 || min > 59 || (h === 24 && min > 0)) return null;
  return h * 60 + min;
}
