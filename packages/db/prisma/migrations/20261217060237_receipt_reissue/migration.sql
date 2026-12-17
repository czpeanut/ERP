-- DropIndex
DROP INDEX "receipts_paymentId_key";

-- CreateIndex
CREATE INDEX "receipts_paymentId_idx" ON "receipts"("paymentId");

-- 同一筆收款最多一張有效（未作廢）收據；作廢後可補開新編號的收據
CREATE UNIQUE INDEX "receipts_one_active_per_payment" ON "receipts" ("paymentId") WHERE "voidedAt" IS NULL;
