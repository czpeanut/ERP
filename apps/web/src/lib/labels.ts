import type { EnrollmentStatus, Role } from '@erp/shared';
import type { components } from '@/api/schema';

type ClassStatus = components['schemas']['ClassStatus'];

/** 列舉的中文名稱。 */
export const ROLE_LABELS: Record<Role, string> = {
  HQ_ADMIN: '總部管理者',
  BRANCH_MANAGER: '分校主任',
  STAFF: '行政人員',
  TEACHER: '老師',
  GUARDIAN: '家長',
};

export const ENROLLMENT_STATUS_LABELS: Record<EnrollmentStatus, string> = {
  ACTIVE: '在讀',
  TRANSFERRED: '已轉班',
  SUSPENDED: '休學',
  WITHDRAWN: '已退班',
  COMPLETED: '已結業',
};

/** 與後端 classes.service 的狀態名稱一致。 */
export const CLASS_STATUS_LABELS: Record<ClassStatus, string> = {
  PLANNED: '籌備中',
  OPEN: '開課中',
  CLOSED: '已結業',
};
