import { ErrorCode, type ErrorResponse } from '@erp/shared';

/**
 * 把資料庫錯誤（Prisma 7 + pg driver adapter）轉成 API 錯誤回應。
 * 認不出來的錯誤回傳 null，交給上層當作 500 處理。
 *
 * 錯誤可能的樣子：
 * - PrismaClientKnownRequestError，code P2002（唯一值）、P2025（找不到）、P2003（外鍵）
 * - PrismaClientKnownRequestError，meta.driverAdapterError.cause 帶有 PostgreSQL 的 SQLSTATE
 * - 直接來自 pg 的錯誤（有 code 與 constraint 欄位）
 */
interface PgCause {
  sqlState?: string;
  message: string;
  constraint?: string;
}

export function mapDatabaseError(err: unknown): ErrorResponse | null {
  if (!err || typeof err !== 'object') return null;
  const e = err as {
    name?: string;
    code?: string;
    message?: string;
    constraint?: string;
    meta?: Record<string, unknown>;
  };

  const cause = extractCause(e);
  const prismaCode = typeof e.code === 'string' && e.code.startsWith('P') ? e.code : undefined;

  if (prismaCode === 'P2025') {
    return error(404, ErrorCode.NOT_FOUND, '找不到指定的資料');
  }

  const message = cause?.message ?? '';
  // trigger 拋出的錯誤：以固定前綴辨識（見 migration tag_trigger_errors）
  const tagged = /ERP_([A-Z_]+):\s*(.*)$/s.exec(message);
  if (tagged) {
    const [, tag, text] = tagged;
    if (tag === 'LEDGER_IMMUTABLE') return error(409, ErrorCode.LEDGER_IMMUTABLE, text!.trim());
    if (tag === 'DAY_CLOSED') return error(409, ErrorCode.DAY_CLOSED, text!.trim());
    if (tag === 'PLAN_LOCKED') return error(409, ErrorCode.PLAN_LOCKED, text!.trim());
    if (tag === 'CONFLICT') return error(409, ErrorCode.CONFLICT, text!.trim());
  }

  const sqlState = cause?.sqlState;
  const constraint = cause?.constraint;

  if (prismaCode === 'P2002' || sqlState === '23505') {
    return error(409, ErrorCode.DUPLICATE, '資料重複', constraint ? { constraint } : undefined);
  }
  if (sqlState === '23P01') {
    if (constraint?.startsWith('sessions_')) {
      const what = constraint.includes('classroom') ? '教室' : '老師';
      return error(409, ErrorCode.SESSION_CONFLICT, `${what}在這個時段已有其他課程`, {
        constraint,
      });
    }
    return error(
      409,
      ErrorCode.CONFLICT,
      '與既有資料的期間重疊',
      constraint ? { constraint } : undefined,
    );
  }
  if (prismaCode === 'P2003' || sqlState === '23503') {
    return error(
      422,
      ErrorCode.CONSTRAINT_VIOLATION,
      '關聯的資料不存在或仍被使用中',
      constraint ? { constraint } : undefined,
    );
  }
  if (sqlState === '23514' || sqlState === '23502') {
    return error(
      422,
      ErrorCode.CONSTRAINT_VIOLATION,
      '資料不符合規則',
      constraint ? { constraint } : undefined,
    );
  }
  return null;
}

function extractCause(e: {
  code?: string;
  message?: string;
  constraint?: string;
  meta?: Record<string, unknown>;
}): PgCause | null {
  const adapter = e.meta?.driverAdapterError as { cause?: Record<string, unknown> } | undefined;
  const c = adapter?.cause;
  if (c) {
    const msg = String(c.originalMessage ?? c.message ?? '');
    const indexName = (c.constraint as { index?: string } | undefined)?.index;
    return {
      sqlState: (c.originalCode ?? c.code) as string | undefined,
      message: msg,
      constraint: indexName ?? constraintFromMessage(msg),
    };
  }
  // 直接來自 pg（例如 $queryRaw 以外的工具）
  if (typeof e.code === 'string' && /^[0-9A-Z]{5}$/.test(e.code) && !e.code.startsWith('P')) {
    const msg = e.message ?? '';
    return {
      sqlState: e.code,
      message: msg,
      constraint: e.constraint ?? constraintFromMessage(msg),
    };
  }
  if (typeof e.message === 'string' && e.message.includes('ERP_')) {
    return { message: e.message };
  }
  return null;
}

function constraintFromMessage(msg: string): string | undefined {
  return /constraint "([^"]+)"/.exec(msg)?.[1];
}

function error(
  statusCode: number,
  code: ErrorCode,
  message: string,
  details?: Record<string, unknown>,
): ErrorResponse {
  return details ? { statusCode, code, message, details } : { statusCode, code, message };
}
