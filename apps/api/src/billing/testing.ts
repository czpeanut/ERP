/**
 * 測試用工具（只給 *.test.ts 使用）。
 */
import type { createPrismaClient } from '@erp/db';

type Client = ReturnType<typeof createPrismaClient>;

/**
 * 清除指定分校的帳務資料。**只能在測試中使用。**
 *
 * 帳務表有「只新增不修改」的 trigger，這裡在單一交易內以 `SET LOCAL session_replication_role = replica`
 * 暫停 trigger（與外鍵檢查）後刪除。這需要資料庫**超級使用者**：CI 與 docker compose 的 erp 使用者是超級使用者，
 * 所以可以執行；本機若用沒有超級使用者權限的帳號連線，這個清除會失敗（測試本身仍會通過，只是留下測試資料）。
 *
 * 正式環境的 API 絕不可用超級使用者連線：超級使用者可以用同樣的方式繞過帳務保護 trigger。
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
