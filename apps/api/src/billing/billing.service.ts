/**
 * 帳務模組（擁有者：A1）對其他模組公開的項目。其他模組從這裡 import：
 *
 *   import { EnrollmentInvoicer } from '../billing/billing.service';
 *
 * - `EnrollmentInvoicer`：`enrollment.created` 的訂閱者（報名後自動開帳單）。
 *   測試若發出假的報名事件，可用 `.overrideProvider(EnrollmentInvoicer).useValue({})` 停用。
 * - 測試清除帳務資料請用 `../billing/testing` 的 `purgeBillingData`（帳務表有只新增不修改的 trigger）。
 */
export { EnrollmentInvoicer } from './invoices/enrollment-invoicer';
