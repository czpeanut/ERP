-- Prisma schema 無法表達的約束。說明見 docs/schema.md「資料庫層約束」。

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ───────────── 分校角色 ─────────────
-- HQ_ADMIN 不屬於任何分校；其他角色必須指定分校。
ALTER TABLE "user_branch_roles"
  ADD CONSTRAINT "user_branch_roles_hq_scope_chk"
  CHECK (("role" = 'HQ_ADMIN') = ("branchId" IS NULL));
-- branchId 為 null 時 UNIQUE 不會擋重複，另加部分唯一索引。
CREATE UNIQUE INDEX "user_branch_roles_hq_unique" ON "user_branch_roles" ("userId") WHERE "branchId" IS NULL;

-- ───────────── 班級與時段 ─────────────
ALTER TABLE "classes"
  ADD CONSTRAINT "classes_term_chk" CHECK ("termStart" <= "termEnd"),
  ADD CONSTRAINT "classes_total_sessions_chk" CHECK ("totalSessions" > 0),
  ADD CONSTRAINT "classes_capacity_chk" CHECK ("capacity" > 0);

ALTER TABLE "class_schedules"
  ADD CONSTRAINT "class_schedules_time_chk"
  CHECK ("weekday" BETWEEN 0 AND 6 AND "startMinute" >= 0 AND "startMinute" < "endMinute" AND "endMinute" <= 1440);

ALTER TABLE "teacher_availabilities"
  ADD CONSTRAINT "teacher_availabilities_time_chk"
  CHECK ("weekday" BETWEEN 0 AND 6 AND "startMinute" >= 0 AND "startMinute" < "endMinute" AND "endMinute" <= 1440);

ALTER TABLE "teacher_availability_exceptions"
  ADD CONSTRAINT "teacher_availability_exceptions_range_chk" CHECK ("startsAt" < "endsAt");

ALTER TABLE "leave_requests"
  ADD CONSTRAINT "leave_requests_range_chk" CHECK ("startsAt" < "endsAt");

-- ───────────── 課堂不衝突（跨分校） ─────────────
-- 同一位老師、同一間教室，未取消的課堂時間不可重疊。半開區間 [startsAt, endsAt)，剛好接續不算重疊。
-- 跨分校交通緩衝時間依分校設定而定，由應用層（排課模組）檢查。
ALTER TABLE "sessions"
  ADD CONSTRAINT "sessions_range_chk" CHECK ("startsAt" < "endsAt"),
  ADD CONSTRAINT "sessions_seq_chk" CHECK ("seq" > 0),
  ADD CONSTRAINT "sessions_teacher_no_overlap"
    EXCLUDE USING gist ("teacherId" WITH =, tstzrange("startsAt", "endsAt", '[)') WITH &&)
    WHERE ("status" <> 'CANCELLED'),
  ADD CONSTRAINT "sessions_classroom_no_overlap"
    EXCLUDE USING gist ("classroomId" WITH =, tstzrange("startsAt", "endsAt", '[)') WITH &&)
    WHERE ("status" <> 'CANCELLED' AND "classroomId" IS NOT NULL);

-- ───────────── 鐘點費率 ─────────────
-- 老師 × 課程 或 老師 × 班級，二擇一；同一組合的生效期間不可重疊。
ALTER TABLE "teacher_rates"
  ADD CONSTRAINT "teacher_rates_target_chk" CHECK (("courseId" IS NULL) <> ("classId" IS NULL)),
  ADD CONSTRAINT "teacher_rates_amount_chk" CHECK ("hourlyRate" >= 0),
  ADD CONSTRAINT "teacher_rates_period_chk" CHECK ("effectiveTo" IS NULL OR "effectiveFrom" < "effectiveTo"),
  ADD CONSTRAINT "teacher_rates_course_no_overlap"
    EXCLUDE USING gist ("teacherId" WITH =, "courseId" WITH =, daterange("effectiveFrom", "effectiveTo", '[)') WITH &&)
    WHERE ("courseId" IS NOT NULL),
  ADD CONSTRAINT "teacher_rates_class_no_overlap"
    EXCLUDE USING gist ("teacherId" WITH =, "classId" WITH =, daterange("effectiveFrom", "effectiveTo", '[)') WITH &&)
    WHERE ("classId" IS NOT NULL);

ALTER TABLE "courses"
  ADD CONSTRAINT "courses_default_rate_chk" CHECK ("defaultHourlyRate" IS NULL OR "defaultHourlyRate" >= 0);

-- ───────────── 金額 ─────────────
ALTER TABLE "fee_plan_items" ADD CONSTRAINT "fee_plan_items_amount_chk" CHECK ("amount" >= 0);
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_amount_chk" CHECK ("amount" <> 0);
ALTER TABLE "payments" ADD CONSTRAINT "payments_amount_chk" CHECK ("amount" <> 0);
ALTER TABLE "payroll_lines" ADD CONSTRAINT "payroll_lines_amount_chk" CHECK ("minutes" > 0 AND "hourlyRate" >= 0 AND "amount" >= 0);
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_amount_chk"
  CHECK ("calculatedAmount" >= 0 AND ("approvedAmount" IS NULL OR "approvedAmount" >= 0));
ALTER TABLE "discount_rules" ADD CONSTRAINT "discount_rules_value_chk"
  CHECK ("value" >= 0 AND ("kind" <> 'PERCENT' OR "value" <= 10000));

-- ───────────── 退費規則區間 ─────────────
ALTER TABLE "refund_rule_tiers" ADD CONSTRAINT "refund_rule_tiers_chk" CHECK (
  "refundBasisPoints" BETWEEN 0 AND 10000
  AND (
    ("kind" = 'BEFORE_START' AND "elapsedNum" IS NULL AND "elapsedDen" IS NULL)
    OR ("kind" = 'ELAPSED_AT_MOST' AND "elapsedDen" > 0 AND "elapsedNum" > 0 AND "elapsedNum" <= "elapsedDen")
  )
);

-- ───────────── 帳務只新增不修改 ─────────────
CREATE FUNCTION erp_reject_ledger_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '帳務紀錄 % 不可 %，請以調整單或沖正處理', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'check_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER invoice_lines_immutable BEFORE UPDATE OR DELETE ON "invoice_lines"
  FOR EACH ROW EXECUTE FUNCTION erp_reject_ledger_change();
CREATE TRIGGER payment_allocations_immutable BEFORE UPDATE OR DELETE ON "payment_allocations"
  FOR EACH ROW EXECUTE FUNCTION erp_reject_ledger_change();
CREATE TRIGGER payments_immutable BEFORE UPDATE OR DELETE ON "payments"
  FOR EACH ROW EXECUTE FUNCTION erp_reject_ledger_change();
CREATE TRIGGER receipts_no_delete BEFORE DELETE ON "receipts"
  FOR EACH ROW EXECUTE FUNCTION erp_reject_ledger_change();

-- 收據只允許「作廢」：voidedAt / voidReason 由 null 改為有值，其他欄位不可改。
CREATE FUNCTION erp_receipt_void_only() RETURNS trigger AS $$
BEGIN
  IF OLD."voidedAt" IS NOT NULL
     OR NEW."voidedAt" IS NULL
     OR NEW."voidReason" IS NULL
     OR (NEW."branchId", NEW."paymentId", NEW."year", NEW."seq", NEW."number", NEW."issuedAt")
        IS DISTINCT FROM (OLD."branchId", OLD."paymentId", OLD."year", OLD."seq", OLD."number", OLD."issuedAt")
  THEN
    RAISE EXCEPTION '收據只能作廢一次，且不可修改其他欄位' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER receipts_void_only BEFORE UPDATE ON "receipts"
  FOR EACH ROW EXECUTE FUNCTION erp_receipt_void_only();

-- ───────────── 日結後不可再收款 ─────────────
CREATE FUNCTION erp_reject_payment_after_close() RETURNS trigger AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "daily_closes"
    WHERE "branchId" = NEW."branchId" AND "businessDate" = NEW."businessDate"
  ) THEN
    RAISE EXCEPTION '分校 % 的營業日 % 已日結，不可新增收款', NEW."branchId", NEW."businessDate"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER payments_reject_after_close BEFORE INSERT ON "payments"
  FOR EACH ROW EXECUTE FUNCTION erp_reject_payment_after_close();

-- 日結紀錄本身也不可修改或刪除（重開帳需由 DBA 處理並留紀錄）。
CREATE TRIGGER daily_closes_immutable BEFORE UPDATE OR DELETE ON "daily_closes"
  FOR EACH ROW EXECUTE FUNCTION erp_reject_ledger_change();
