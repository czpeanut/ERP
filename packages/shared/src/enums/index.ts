/**
 * 全系統共用的列舉。packages/db/prisma/schema.prisma 中的 enum 必須與此一致，
 * 修改任一邊都要同步另一邊（由 A0 負責；packages/db 有測試檢查兩邊一致）。
 */

export const Role = {
  HQ_ADMIN: 'HQ_ADMIN', // 總部管理者：所有分校
  BRANCH_MANAGER: 'BRANCH_MANAGER', // 分校主任
  STAFF: 'STAFF', // 行政人員
  TEACHER: 'TEACHER',
  GUARDIAN: 'GUARDIAN', // 家長（Phase 3）
} as const;
export type Role = (typeof Role)[keyof typeof Role];

export const EnrollmentStatus = {
  ACTIVE: 'ACTIVE',
  TRANSFERRED: 'TRANSFERRED',
  SUSPENDED: 'SUSPENDED',
  WITHDRAWN: 'WITHDRAWN',
  COMPLETED: 'COMPLETED',
} as const;
export type EnrollmentStatus = (typeof EnrollmentStatus)[keyof typeof EnrollmentStatus];

export const PaymentMethod = {
  CASH: 'CASH',
  BANK_TRANSFER: 'BANK_TRANSFER',
  CARD: 'CARD',
} as const;
export type PaymentMethod = (typeof PaymentMethod)[keyof typeof PaymentMethod];

export const InvoiceStatus = {
  OPEN: 'OPEN',
  PARTIALLY_PAID: 'PARTIALLY_PAID',
  PAID: 'PAID',
  VOID: 'VOID',
} as const;
export type InvoiceStatus = (typeof InvoiceStatus)[keyof typeof InvoiceStatus];

export const SessionStatus = {
  SCHEDULED: 'SCHEDULED',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
} as const;
export type SessionStatus = (typeof SessionStatus)[keyof typeof SessionStatus];

export const AttendanceStatus = {
  PRESENT: 'PRESENT',
  ABSENT: 'ABSENT',
  LEAVE: 'LEAVE',
  LATE: 'LATE',
} as const;
export type AttendanceStatus = (typeof AttendanceStatus)[keyof typeof AttendanceStatus];

/** 指定目前操作分校的 HTTP 標頭。所有分校層級的 API 都需要。 */
export const BRANCH_HEADER = 'x-branch-id';
