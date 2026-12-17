-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "feePlanId" TEXT;

-- CreateIndex
CREATE INDEX "invoices_feePlanId_idx" ON "invoices"("feePlanId");

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_feePlanId_fkey" FOREIGN KEY ("feePlanId") REFERENCES "fee_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 每班最多一個預設收費方案（Prisma 無法表達 partial unique index）
CREATE UNIQUE INDEX "fee_plans_one_default_per_class" ON "fee_plans" ("classId") WHERE "isDefault";
