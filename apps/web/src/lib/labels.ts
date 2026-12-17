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
  REGION_MANAGER: '區主任',
  TEAM_LEADER: '團隊負責人',
  VENDOR: '廠商',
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

type FeeItemKind = components['schemas']['FeeItemKind'];
type InvoiceLineKind = components['schemas']['InvoiceLineKind'];
type InvoiceStatus = components['schemas']['InvoiceStatus'];

export const FEE_ITEM_KIND_LABELS: Record<FeeItemKind, string> = {
  TUITION: '學費',
  MATERIAL: '教材費',
  REGISTRATION: '報名費',
  OTHER: '其他',
};

export const INVOICE_LINE_KIND_LABELS: Record<InvoiceLineKind, string> = {
  ...FEE_ITEM_KIND_LABELS,
  DISCOUNT: '折扣',
};

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  OPEN: '未付款',
  PARTIALLY_PAID: '部分付款',
  PAID: '已付清',
  VOID: '已作廢',
};

type PaymentMethod = components['schemas']['PaymentMethod'];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: '現金',
  BANK_TRANSFER: '轉帳',
  CARD: '刷卡',
};
