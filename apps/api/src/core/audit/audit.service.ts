import { Injectable } from '@nestjs/common';
import { Prisma } from '@erp/db';
import { PrismaService } from '../../prisma/prisma.service';
import { currentAuditContext } from './audit-context';

/** 常用的動作名稱；需要其他動作時可直接傳字串（小寫、kebab-case）。 */
export type AuditAction =
  | 'create'
  | 'update'
  | 'delete'
  | 'approve'
  | 'reject'
  | 'void'
  | 'reverse'
  | 'login'
  | 'logout'
  | (string & {});

export interface AuditEntry {
  action: AuditAction;
  /** 資料表名稱（schema.prisma 的 @@map），例如 `students`、`invoices`。 */
  entity: string;
  entityId: string;
  /** 修改前的資料（新增時省略）。 */
  before?: unknown;
  /** 修改後的資料（刪除時省略）。 */
  after?: unknown;
  /**
   * 覆寫自動帶入的分校。分校層級的 API 會自動帶入 `@CurrentBranch()`；
   * 總部 API 異動某分校的資料時（例如修改分校設定）請明確傳入。
   */
  branchId?: string | null;
  /** 覆寫自動帶入的使用者，例如登入時請求中還沒有使用者。 */
  userId?: string | null;
}

/** 不寫進稽核日誌的欄位（密碼雜湊、Session token 等）。 */
const REDACTED_KEYS = /password|secret|token/i;

/**
 * 稽核日誌。所有寫入操作都要記錄：誰（使用者）、何時、哪個分校、改了什麼。
 *
 * 使用者、分校、IP 由 AuditContextInterceptor 自動帶入。
 * 要和業務資料同時成立或同時回復時，把目前的交易 `tx` 傳進來。
 *
 * @example
 *   await this.prisma.$transaction(async (tx) => {
 *     const student = await tx.student.update({ where: { id }, data });
 *     await this.audit.record(
 *       { action: 'update', entity: 'students', entityId: id, before, after: student },
 *       tx,
 *     );
 *   });
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry, tx?: Prisma.TransactionClient): Promise<void> {
    const ctx = currentAuditContext();
    await (tx ?? this.prisma).auditLog.create({
      data: {
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId,
        userId: entry.userId !== undefined ? entry.userId : (ctx?.userId ?? null),
        branchId: entry.branchId !== undefined ? entry.branchId : (ctx?.branchId ?? null),
        ip: ctx?.ip ?? null,
        before: toAuditJson(entry.before),
        after: toAuditJson(entry.after),
      },
    });
  }
}

/** 轉成可存入 Json 欄位的值：Date → ISO 字串、BigInt → 字串、去掉敏感欄位。 */
export function toAuditJson(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  const text = JSON.stringify(value, (key, v: unknown) => {
    if (key && REDACTED_KEYS.test(key)) return undefined;
    if (typeof v === 'bigint') return v.toString();
    return v;
  });
  return JSON.parse(text) as Prisma.InputJsonValue;
}
