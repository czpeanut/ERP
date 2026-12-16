/**
 * 測試用工具（只給 *.test.ts 使用）。
 */
import type { createPrismaClient } from '@erp/db';

type Client = ReturnType<typeof createPrismaClient>;

/**
 * 清除指定分校的帳務資料。帳務表有「只新增不修改」的 trigger，
 * 這裡在單一交易內以 `session_replication_role = replica` 暫停 trigger 後刪除（需要資料庫超級使用者，
 * 本機與 CI 的 erp 使用者皆是）。只能在測試中使用。
 */
export async function purgeBillingData(prisma: Client, branchIds: string[]): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SET LOCAL session_replication_role = replica`);
    const branch = { branchId: { in: branchIds } };
    await tx.receipt.deleteMany({ where: branch });
    await tx.receiptSequence.deleteMany({ where: branch });
    await tx.paymentAllocation.deleteMany({ where: { payment: branch } });
    await tx.payment.deleteMany({ where: branch });
    await tx.adjustment.deleteMany({ where: branch });
    await tx.invoiceLine.deleteMany({ where: { invoice: branch } });
    await tx.invoice.deleteMany({ where: branch });
    await tx.dailyClose.deleteMany({ where: branch });
    await tx.feePlanItem.deleteMany({ where: { feePlan: { class: branch } } });
    await tx.feePlan.deleteMany({ where: { class: branch } });
  });
}
