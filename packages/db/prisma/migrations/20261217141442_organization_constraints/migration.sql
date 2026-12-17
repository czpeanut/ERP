-- 組織相關、Prisma schema 無法表達的約束。說明見 docs/schema.md「資料庫層約束」。
-- 與新增 Role 值的 migration 分開：PostgreSQL 新增的 enum 值要在交易提交後才能使用。

-- ───────────── 不綁分校的角色 ─────────────
-- HQ_ADMIN、TEAM_LEADER（負責的團隊見 teams.leaderId）、VENDOR 不屬於任何分校；其他角色必須指定分校。
ALTER TABLE "user_branch_roles" DROP CONSTRAINT "user_branch_roles_hq_scope_chk";
ALTER TABLE "user_branch_roles"
  ADD CONSTRAINT "user_branch_roles_branch_scope_chk"
  CHECK (("role" IN ('HQ_ADMIN', 'TEAM_LEADER', 'VENDOR')) = ("branchId" IS NULL));
DROP INDEX "user_branch_roles_hq_unique";
CREATE UNIQUE INDEX "user_branch_roles_global_unique" ON "user_branch_roles" ("userId", "role") WHERE "branchId" IS NULL;

-- ───────────── 團隊 ─────────────
-- 每位老師最多一個主要團隊；兼任的團隊 isPrimary = false。
CREATE UNIQUE INDEX "team_members_one_primary" ON "team_members" ("teacherId") WHERE "isPrimary";
