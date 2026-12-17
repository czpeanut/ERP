import type { EnrollmentStatus, Role } from '@erp/shared';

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
