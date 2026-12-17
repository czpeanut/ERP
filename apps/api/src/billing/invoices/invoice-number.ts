import type { Prisma } from '@erp/db';
import { lockKey } from '../shared/locks';

/**
 * 帳單編號：`INV-<年度>-<6 位流水號>`，例如 `INV-2027-000123`。
 *
 * - 分校內唯一（`@@unique([branchId, number])`），各分校各自從 000001 起編，每年重新起算。
 * - 年度為開立當下的台北年度。
 * - 取號時以 advisory lock 鎖定「分校 × 年度」，同一分校同一年度的開立依序處理，
 *   取目前最大號 + 1。開立失敗時交易回復，號碼不會被占用，因此不跳號。
 * - 帳單不會被刪除（只能作廢），作廢的號碼不重用。
 */
export function formatInvoiceNumber(year: number, seq: number): string {
  return `INV-${year}-${String(seq).padStart(6, '0')}`;
}

export async function nextInvoiceNumber(
  tx: Prisma.TransactionClient,
  branchId: string,
  year: number,
): Promise<string> {
  await lockKey(tx, `invoice_number:${branchId}:${year}`);
  const prefix = `INV-${year}-`;
  const last = await tx.invoice.findFirst({
    where: { branchId, number: { startsWith: prefix } },
    orderBy: { number: 'desc' },
    select: { number: true },
  });
  const lastSeq = last ? Number.parseInt(last.number.slice(prefix.length), 10) : 0;
  return formatInvoiceNumber(year, lastSeq + 1);
}
