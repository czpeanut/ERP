-- 排課校稿流程的約束（Prisma 無法表達的部分），記錄於 docs/schema.md。

ALTER TABLE "classes"
  ADD CONSTRAINT "classes_grade_chk" CHECK ("grade" IS NULL OR "grade" BETWEEN 1 AND 3);

ALTER TABLE "schedule_preferences"
  ADD CONSTRAINT "schedule_preferences_weekday_chk" CHECK ("weekday" BETWEEN 0 AND 6);

ALTER TABLE "branch_closed_slots"
  ADD CONSTRAINT "branch_closed_slots_weekday_chk" CHECK ("weekday" BETWEEN 0 AND 6),
  ADD CONSTRAINT "branch_closed_slots_minutes_chk"
    CHECK ("startMinute" >= 0 AND "startMinute" < "endMinute" AND "endMinute" <= 1440);

-- 校稿意見只新增，不可修改
CREATE FUNCTION erp_plan_comments_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'ERP_PLAN_LOCKED: 校稿意見送出後不可修改' USING ERRCODE = 'check_violation';
END $$;

CREATE TRIGGER plan_comments_immutable
  BEFORE UPDATE ON "plan_comments"
  FOR EACH ROW EXECUTE FUNCTION erp_plan_comments_immutable();

-- 課表版本不在「排課中」（DRAFTING）時，版本內的班級與排課規則不可修改
CREATE FUNCTION erp_plan_is_locked(plan_id text) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT plan_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM "schedule_plans" WHERE "id" = plan_id AND "status" <> 'DRAFTING'
  )
$$;

CREATE FUNCTION erp_classes_plan_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') AND NEW."planId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "schedule_plans" WHERE "id" = NEW."planId" AND "branchId" = NEW."branchId"
  ) THEN
    RAISE EXCEPTION 'ERP_PLAN_LOCKED: 班級與課表版本必須屬於同一間分校' USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF erp_plan_is_locked(NEW."planId") THEN
      RAISE EXCEPTION 'ERP_PLAN_LOCKED: 課表版本已送出校稿，不可新增班級' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF erp_plan_is_locked(OLD."planId") THEN
      RAISE EXCEPTION 'ERP_PLAN_LOCKED: 課表版本已送出校稿，不可刪除班級' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;

  -- UPDATE：開班、結業等狀態變更不受限制；排課相關欄位在鎖定期間不可修改
  IF (erp_plan_is_locked(OLD."planId") OR erp_plan_is_locked(NEW."planId")) AND (
    NEW."planId" IS DISTINCT FROM OLD."planId"
    OR NEW."branchId" IS DISTINCT FROM OLD."branchId"
    OR NEW."courseId" IS DISTINCT FROM OLD."courseId"
    OR NEW."code" IS DISTINCT FROM OLD."code"
    OR NEW."name" IS DISTINCT FROM OLD."name"
    OR NEW."termStart" IS DISTINCT FROM OLD."termStart"
    OR NEW."termEnd" IS DISTINCT FROM OLD."termEnd"
    OR NEW."totalSessions" IS DISTINCT FROM OLD."totalSessions"
    OR NEW."capacity" IS DISTINCT FROM OLD."capacity"
    OR NEW."schoolLevel" IS DISTINCT FROM OLD."schoolLevel"
    OR NEW."grade" IS DISTINCT FROM OLD."grade"
    OR NEW."previousClassId" IS DISTINCT FROM OLD."previousClassId"
  ) THEN
    RAISE EXCEPTION 'ERP_PLAN_LOCKED: 課表版本已送出校稿，不可修改班級' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER classes_plan_guard
  BEFORE INSERT OR UPDATE OR DELETE ON "classes"
  FOR EACH ROW EXECUTE FUNCTION erp_classes_plan_guard();

CREATE FUNCTION erp_class_schedules_plan_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  locked boolean;
BEGIN
  SELECT bool_or(erp_plan_is_locked(c."planId")) INTO locked
  FROM "classes" c
  WHERE c."id" IN (
    CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE NEW."classId" END,
    CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD."classId" END
  );
  IF locked THEN
    RAISE EXCEPTION 'ERP_PLAN_LOCKED: 課表版本已送出校稿，不可修改排課' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER class_schedules_plan_guard
  BEFORE INSERT OR UPDATE OR DELETE ON "class_schedules"
  FOR EACH ROW EXECUTE FUNCTION erp_class_schedules_plan_guard();
