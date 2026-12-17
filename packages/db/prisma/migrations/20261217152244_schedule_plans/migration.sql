-- CreateEnum
CREATE TYPE "SchedulePlanStatus" AS ENUM ('DRAFTING', 'BRANCH_REVIEW', 'TEAM_REVIEW', 'FINALIZED');

-- CreateEnum
CREATE TYPE "DayPart" AS ENUM ('MORNING', 'AFTERNOON', 'EVENING');

-- AlterTable
ALTER TABLE "classes" ADD COLUMN     "grade" INTEGER,
ADD COLUMN     "planId" TEXT,
ADD COLUMN     "previousClassId" TEXT,
ADD COLUMN     "schoolLevel" "SchoolLevel";

-- CreateTable
CREATE TABLE "schedule_plans" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "term" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "SchedulePlanStatus" NOT NULL DEFAULT 'DRAFTING',
    "previousPlanId" TEXT,
    "finalizedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "schedule_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "schedule_preferences" (
    "planId" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "dayPart" "DayPart" NOT NULL,
    "willing" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,

    CONSTRAINT "schedule_preferences_pkey" PRIMARY KEY ("planId","weekday","dayPart")
);

-- CreateTable
CREATE TABLE "branch_closed_slots" (
    "id" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "note" TEXT,

    CONSTRAINT "branch_closed_slots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_comments" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "stage" "SchedulePlanStatus" NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plan_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_team_reviews" (
    "planId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "teacherReviewOpenedAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),
    "completedById" TEXT,
    "note" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "plan_team_reviews_pkey" PRIMARY KEY ("planId","teamId")
);

-- CreateTable
CREATE TABLE "plan_teacher_reviews" (
    "planId" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "reply" TEXT NOT NULL,
    "repliedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "plan_teacher_reviews_pkey" PRIMARY KEY ("planId","teacherId")
);

-- CreateIndex
CREATE UNIQUE INDEX "schedule_plans_previousPlanId_key" ON "schedule_plans"("previousPlanId");

-- CreateIndex
CREATE UNIQUE INDEX "schedule_plans_branchId_term_key" ON "schedule_plans"("branchId", "term");

-- CreateIndex
CREATE INDEX "branch_closed_slots_branchId_idx" ON "branch_closed_slots"("branchId");

-- CreateIndex
CREATE INDEX "plan_comments_planId_createdAt_idx" ON "plan_comments"("planId", "createdAt");

-- CreateIndex
CREATE INDEX "plan_team_reviews_teamId_idx" ON "plan_team_reviews"("teamId");

-- CreateIndex
CREATE INDEX "plan_teacher_reviews_teacherId_idx" ON "plan_teacher_reviews"("teacherId");

-- CreateIndex
CREATE INDEX "classes_planId_idx" ON "classes"("planId");

-- AddForeignKey
ALTER TABLE "classes" ADD CONSTRAINT "classes_planId_fkey" FOREIGN KEY ("planId") REFERENCES "schedule_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "classes" ADD CONSTRAINT "classes_previousClassId_fkey" FOREIGN KEY ("previousClassId") REFERENCES "classes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_plans" ADD CONSTRAINT "schedule_plans_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_plans" ADD CONSTRAINT "schedule_plans_previousPlanId_fkey" FOREIGN KEY ("previousPlanId") REFERENCES "schedule_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_preferences" ADD CONSTRAINT "schedule_preferences_planId_fkey" FOREIGN KEY ("planId") REFERENCES "schedule_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_closed_slots" ADD CONSTRAINT "branch_closed_slots_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_comments" ADD CONSTRAINT "plan_comments_planId_fkey" FOREIGN KEY ("planId") REFERENCES "schedule_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_comments" ADD CONSTRAINT "plan_comments_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_team_reviews" ADD CONSTRAINT "plan_team_reviews_planId_fkey" FOREIGN KEY ("planId") REFERENCES "schedule_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_team_reviews" ADD CONSTRAINT "plan_team_reviews_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_team_reviews" ADD CONSTRAINT "plan_team_reviews_completedById_fkey" FOREIGN KEY ("completedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_teacher_reviews" ADD CONSTRAINT "plan_teacher_reviews_planId_fkey" FOREIGN KEY ("planId") REFERENCES "schedule_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_teacher_reviews" ADD CONSTRAINT "plan_teacher_reviews_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "teachers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
