import { formatTwd, TAIPEI_TZ } from '@erp/shared';

/**
 * 顯示用格式。金額一律是整數元；日期時間一律以台北時間顯示。
 */

/** 12345 → "NT$12,345" */
export function formatMoney(amount: number): string {
  return formatTwd(amount);
}

const dateTimeFormatter = new Intl.DateTimeFormat('zh-TW', {
  timeZone: TAIPEI_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** ISO 時間點（UTC）→ 台北時間 "2027/03/02 19:00" */
export function formatDateTime(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  const parts = Object.fromEntries(
    dateTimeFormatter.formatToParts(d).map((p) => [p.type, p.value]),
  );
  const hour = parts.hour === '24' ? '00' : parts.hour;
  return `${parts.year}/${parts.month}/${parts.day} ${hour}:${parts.minute}`;
}

/** 台北日期 "2027-03-02" → "2027/03/02"（API 的日期欄位已是台北日期，不做時區換算） */
export function formatDate(date: string | null | undefined): string {
  if (!date) return '—';
  return date.replaceAll('-', '/');
}

/** 每天的時刻（午夜起算分鐘數）→ "19:00" */
export function formatMinuteOfDay(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'] as const;

/** 0 = 星期日 … 6 = 星期六 */
export function formatWeekday(weekday: number): string {
  return `星期${WEEKDAYS[weekday] ?? '?'}`;
}

/** 0 → "日"、2 → "二" */
export function formatWeekdayShort(weekday: number): string {
  return WEEKDAYS[weekday] ?? '?';
}
