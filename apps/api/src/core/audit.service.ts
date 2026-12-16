/**
 * 稽核日誌服務（擁有者：A3）。其他模組從這裡 import：
 *
 *   import { AuditService } from '../core/audit.service';
 */
export { AuditService, type AuditAction, type AuditEntry } from './audit/audit.service';
export { runWithAuditContext, type AuditContext } from './audit/audit-context';
