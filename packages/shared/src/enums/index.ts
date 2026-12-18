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
  REGION_MANAGER: 'REGION_MANAGER', // 區主任：被指派的每間分校各一筆角色
  TEAM_LEADER: 'TEAM_LEADER', // 團隊負責人：負責的團隊見 Team.leaderId，角色本身不帶分校
  VENDOR: 'VENDOR', // 廠商（書務）
} as const;
export type Role = (typeof Role)[keyof typeof Role];

/** 不綁分校的角色（user_branch_roles.branchId 為 null）；其他角色必須指定分校。與資料庫約束一致。 */
export const GLOBAL_ROLES: readonly Role[] = [Role.HQ_ADMIN, Role.TEAM_LEADER, Role.VENDOR];
export const isGlobalRole = (role: Role): boolean => GLOBAL_ROLES.includes(role);

export const SchoolLevel = {
  JUNIOR: 'JUNIOR', // 國中
  SENIOR: 'SENIOR', // 高中
} as const;
export type SchoolLevel = (typeof SchoolLevel)[keyof typeof SchoolLevel];

/** 課表版本的校稿流程：排課中 → 班部校稿 → 團隊校稿 → 定稿 */
export const SchedulePlanStatus = {
  DRAFTING: 'DRAFTING',
  BRANCH_REVIEW: 'BRANCH_REVIEW',
  TEAM_REVIEW: 'TEAM_REVIEW',
  FINALIZED: 'FINALIZED',
} as const;
export type SchedulePlanStatus = (typeof SchedulePlanStatus)[keyof typeof SchedulePlanStatus];

export const DayPart = {
  MORNING: 'MORNING', // 早
  AFTERNOON: 'AFTERNOON', // 午
  EVENING: 'EVENING', // 晚
} as const;
export type DayPart = (typeof DayPart)[keyof typeof DayPart];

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

export const BookOrderKind = {
  INITIAL: 'INITIAL',
  RESTOCK: 'RESTOCK',
} as const;
export type BookOrderKind = (typeof BookOrderKind)[keyof typeof BookOrderKind];

export const BookOrderStatus = {
  ORDERED: 'ORDERED',
  IN_PRODUCTION: 'IN_PRODUCTION',
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
} as const;
export type BookOrderStatus = (typeof BookOrderStatus)[keyof typeof BookOrderStatus];

export const BookMovementKind = {
  RECEIVED: 'RECEIVED',
  RESTOCKED: 'RESTOCKED',
  ISSUED: 'ISSUED',
  CARRIED_FORWARD: 'CARRIED_FORWARD',
} as const;
export type BookMovementKind = (typeof BookMovementKind)[keyof typeof BookMovementKind];

export const ReportPeriod = {
  WEEKLY: 'WEEKLY',
  MONTHLY: 'MONTHLY',
} as const;
export type ReportPeriod = (typeof ReportPeriod)[keyof typeof ReportPeriod];

/** 指定目前操作分校的 HTTP 標頭。所有分校層級的 API 都需要。 */
export const BRANCH_HEADER = 'x-branch-id';
/** 團隊層級 API 的團隊 ID 標頭（見 @TeamScoped）。 */
export const TEAM_HEADER = 'x-team-id';
/** 廠商入口 API 的廠商 ID 標頭（見 @VendorScoped）。 */
export const VENDOR_HEADER = 'x-vendor-id';
