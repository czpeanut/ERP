import type { Prisma } from '@erp/db';

/**
 * 交易層級的 advisory lock：同一個 key 的交易依序執行，交易結束時自動釋放。
 * 用在沒有可以 `SELECT … FOR UPDATE` 的資料列時（例如班級的第一個收費方案、分校當年度的第一張帳單）。
 */
export async function lockKey(tx: Prisma.TransactionClient, key: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}
