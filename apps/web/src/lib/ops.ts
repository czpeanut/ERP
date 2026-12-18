import type { components } from '@/api/schema';

export type MyTask = components['schemas']['MyTaskDto'];
export type Task = components['schemas']['TaskDto'];
export type TaskDetail = components['schemas']['TaskDetailDto'];
export type ReportForm = components['schemas']['ReportFormDto'];
export type ReportPeriod = components['schemas']['ReportPeriod'];
export type ReportValueCompare = components['schemas']['ReportValueCompareDto'];
export type MonthlyFigures = components['schemas']['MonthlyFiguresDto'];

export const opsKeys = {
  myTasks: ['me', 'tasks'] as const,
  assigned: ['me', 'assigned-tasks'] as const,
  task: (id: string) => ['me', 'assigned-tasks', id] as const,
  targets: ['me', 'task-targets'] as const,
  reportForms: ['me', 'report-forms'] as const,
  reportForm: (id: string) => ['me', 'report-forms', id] as const,
  branchReports: ['reports'] as const,
  myMonthly: ['me', 'monthly-reports'] as const,
};

export const REPORT_PERIOD_LABELS: Record<ReportPeriod, string> = {
  WEEKLY: '每週',
  MONTHLY: '每月',
};

/** 台北日期 + 時刻 → ISO（帶 +08:00），例如截止時間。 */
export function taipeiIso(date: string, time: string): string {
  return `${date}T${time}:00+08:00`;
}

/** 'YYYY-MM' 加減月數。 */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

export function monthLabel(month: string): string {
  const [y, m] = month.split('-');
  return `${y} 年 ${Number(m)} 月`;
}

/** 與比較值的差異文字，例如「+3」「−2」；沒有比較值時為 null。 */
export function diffText(value: number | null, base: number | null): string | null {
  if (value === null || base === null) return null;
  const d = value - base;
  if (d === 0) return '±0';
  return d > 0 ? `+${d}` : `−${-d}`;
}

/** 截止時間的狀態：已繳交、已逾期、兩週內到期、其他。 */
export function dueState(
  dueAt: string,
  submittedAt: string | null,
  now = Date.now(),
): 'done' | 'overdue' | 'soon' | 'later' {
  if (submittedAt) return 'done';
  const due = Date.parse(dueAt);
  if (due <= now) return 'overdue';
  return due - now <= 14 * 86_400_000 ? 'soon' : 'later';
}
