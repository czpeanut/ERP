-- 讓 trigger 拋出的錯誤可被 API 辨識：訊息以固定前綴開頭（ERP_<錯誤種類>:），
-- apps/api/src/common/http/db-error.ts 依前綴轉成對應的錯誤碼。訊息其餘部分不變。

CREATE OR REPLACE FUNCTION erp_reject_ledger_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'ERP_LEDGER_IMMUTABLE: 帳務紀錄 % 不可 %，請以調整單或沖正處理', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'check_violation';
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION erp_receipt_void_only() RETURNS trigger AS $$
BEGIN
  IF OLD."voidedAt" IS NOT NULL
     OR NEW."voidedAt" IS NULL
     OR NEW."voidReason" IS NULL
     OR (NEW."branchId", NEW."paymentId", NEW."year", NEW."seq", NEW."number", NEW."issuedAt")
        IS DISTINCT FROM (OLD."branchId", OLD."paymentId", OLD."year", OLD."seq", OLD."number", OLD."issuedAt")
  THEN
    RAISE EXCEPTION 'ERP_LEDGER_IMMUTABLE: 收據只能作廢一次，且不可修改其他欄位' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION erp_reject_payment_after_close() RETURNS trigger AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "daily_closes"
    WHERE "branchId" = NEW."branchId" AND "businessDate" = NEW."businessDate"
  ) THEN
    RAISE EXCEPTION 'ERP_DAY_CLOSED: 分校 % 的營業日 % 已日結，不可新增收款', NEW."branchId", NEW."businessDate"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
