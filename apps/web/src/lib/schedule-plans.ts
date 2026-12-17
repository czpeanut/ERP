import type { components } from '@/api/schema';

export type SchedulePlan = components['schemas']['SchedulePlanDto'];
export type SchedulePlanDetail = components['schemas']['SchedulePlanDetailDto'];
export type SchedulePlanStatus = components['schemas']['SchedulePlanStatus'];
export type DayPart = components['schemas']['DayPart'];
export type PlanScheduleEntry = components['schemas']['PlanScheduleEntryDto'];
export type TeacherPlanView = components['schemas']['TeacherPlanView'];

export const PLAN_STATUS_LABELS: Record<SchedulePlanStatus, string> = {
  DRAFTING: '排課中',
  BRANCH_REVIEW: '班部校稿',
  TEAM_REVIEW: '團隊校稿',
  FINALIZED: '定稿',
};

export const PLAN_STATUS_ORDER: SchedulePlanStatus[] = [
  'DRAFTING',
  'BRANCH_REVIEW',
  'TEAM_REVIEW',
  'FINALIZED',
];

export const DAY_PARTS: DayPart[] = ['MORNING', 'AFTERNOON', 'EVENING'];
export const DAY_PART_LABELS: Record<DayPart, string> = {
  MORNING: '早',
  AFTERNOON: '午',
  EVENING: '晚',
};

export const TEACHER_VIEW_LABELS: Record<TeacherPlanView, string> = {
  DRAFTING: '排課中',
  REVIEWING: '講師校稿中',
  FINALIZED: '定稿',
};

/** 星期一排在最前面（補習班的一週從週一開始看）。 */
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** 年級標籤：國中 1 → 國一、高中 3 → 高三 */
export function gradeLabel(
  schoolLevel: 'JUNIOR' | 'SENIOR' | null | undefined,
  grade: number | null | undefined,
): string | null {
  if (!grade) return null;
  const word = ['一', '二', '三'][grade - 1] ?? String(grade);
  return `${schoolLevel === 'SENIOR' ? '高' : schoolLevel === 'JUNIOR' ? '國' : ''}${word}`;
}

/** 課表版本的查詢 key（屬於分校，切換分校時會清除）。 */
export const planKeys = {
  all: ['schedule-plans'] as const,
  detail: (id: string) => ['schedule-plans', id] as const,
  closedSlots: ['closed-slots'] as const,
};
