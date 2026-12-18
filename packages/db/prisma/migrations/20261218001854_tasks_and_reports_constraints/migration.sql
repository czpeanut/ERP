-- 任務與數據回報的約束（Prisma 無法表達的部分），記錄於 docs/schema.md。

ALTER TABLE "task_assignments"
  ADD CONSTRAINT "task_assignments_one_target_chk"
    CHECK (num_nonnulls("branchId", "teamId", "userId") = 1);

CREATE UNIQUE INDEX "task_assignments_task_branch_key"
  ON "task_assignments" ("taskId", "branchId") WHERE "branchId" IS NOT NULL;
CREATE UNIQUE INDEX "task_assignments_task_team_key"
  ON "task_assignments" ("taskId", "teamId") WHERE "teamId" IS NOT NULL;
CREATE UNIQUE INDEX "task_assignments_task_user_key"
  ON "task_assignments" ("taskId", "userId") WHERE "userId" IS NOT NULL;

ALTER TABLE "teacher_monthly_reports"
  ADD CONSTRAINT "teacher_monthly_reports_month_chk" CHECK (EXTRACT(DAY FROM "month") = 1),
  ADD CONSTRAINT "teacher_monthly_reports_values_chk"
    CHECK ("students" >= 0 AND "trials" >= 0 AND "retained" >= 0);

