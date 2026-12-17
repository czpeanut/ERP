import { ForbiddenException, Injectable } from '@nestjs/common';
import type { Prisma } from '@erp/db';
import { ErrorCode } from '@erp/shared';
import type { AuthUser } from '../../common/auth/auth-user';
import { AuditService } from '../../core/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { formatDateOnly } from '../shared/dates';
import { conflict, notFound } from '../shared/errors';
import type {
  CompleteTeamReviewDto,
  CreatePlanCommentDto,
  PlanCommentDto,
  PlanScheduleEntryDto,
  TeacherPlanReplyDto,
  TeacherPlanScheduleDto,
  TeamPlanReviewDetailDto,
  TeamPlanReviewDto,
} from './plans.dto';
import { PlansService } from './plans.service';

const entryInclude = {
  teacher: { select: { name: true, stageName: true } },
  classroom: { select: { name: true } },
  class: {
    select: {
      id: true,
      code: true,
      name: true,
      grade: true,
      planId: true,
      branch: { select: { name: true } },
    },
  },
} as const;
type EntryRow = Prisma.ClassScheduleGetPayload<{ include: typeof entryInclude }>;

/**
 * 團隊校稿與講師校稿。
 * - 團隊負責人（@TeamScoped）看到自己團隊講師在版本中的課，勾選「講師校稿」後講師才看得到；
 *   講師回覆後，團隊負責人勾選「校稿完成」。
 * - 講師（帳號已關聯老師資料）只看得到已開放講師校稿或已定稿的版本，其他一律顯示「排課中」。
 */
@Injectable()
export class PlanReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly plans: PlansService,
  ) {}

  // ───────────── 團隊負責人 ─────────────

  async listForTeam(teamId: string): Promise<TeamPlanReviewDto[]> {
    const rows = await this.prisma.planTeamReview.findMany({
      where: { teamId },
      select: { planId: true },
      orderBy: { plan: { term: 'desc' } },
    });
    const result: TeamPlanReviewDto[] = [];
    for (const { planId } of rows) {
      result.push(await this.summary(this.prisma, planId, teamId));
    }
    return result;
  }

  async getForTeam(teamId: string, planId: string): Promise<TeamPlanReviewDetailDto> {
    const db = this.prisma;
    const base = await this.summary(db, planId, teamId);
    const teacherIds = base.review.teachers.map((t) => t.teacherId);
    const entries = await this.entries(db, { class: { planId }, teacherId: { in: teacherIds } });
    const otherEntries = await this.entries(db, {
      teacherId: { in: teacherIds },
      class: {
        planId: { not: planId },
        plan: { term: base.plan.term, status: { in: ['TEAM_REVIEW', 'FINALIZED'] } },
      },
    });
    const plan = await this.plans.get(base.plan.branchId, planId);
    return { ...base, entries, otherEntries, comments: plan.comments };
  }

  /** 勾選「講師校稿」：之後團隊講師看得到這個版本的課並可以回覆。 */
  openTeacherReview(teamId: string, planId: string): Promise<TeamPlanReviewDto> {
    return this.updateReview(teamId, planId, 'open_teacher_review', async (tx, review) => {
      if (review.teacherReviewOpenedAt) return;
      await tx.planTeamReview.update({
        where: { planId_teamId: { planId, teamId } },
        data: { teacherReviewOpenedAt: new Date() },
      });
    });
  }

  /** 勾選「校稿完成」。 */
  complete(
    teamId: string,
    planId: string,
    user: AuthUser,
    dto: CompleteTeamReviewDto,
  ): Promise<TeamPlanReviewDto> {
    return this.updateReview(teamId, planId, 'complete_team_review', async (tx) => {
      await tx.planTeamReview.update({
        where: { planId_teamId: { planId, teamId } },
        data: { completedAt: new Date(), completedById: user.id, note: dto.note?.trim() || null },
      });
    });
  }

  async commentForTeam(
    teamId: string,
    planId: string,
    user: AuthUser,
    dto: CreatePlanCommentDto,
  ): Promise<PlanCommentDto> {
    await this.findTeamReview(this.prisma, teamId, planId);
    return this.plans.addComment(planId, user, dto, null);
  }

  // ───────────── 講師 ─────────────

  async listForTeacher(user: AuthUser): Promise<TeacherPlanScheduleDto[]> {
    const teacher = await this.linkedTeacher(user);
    if (!teacher) return [];
    const rows = await this.entries(this.prisma, {
      teacherId: teacher.id,
      class: { planId: { not: null } },
    });
    const planIds = [...new Set(rows.map((r) => r.planId))];
    const result: TeacherPlanScheduleDto[] = [];
    for (const planId of planIds) {
      result.push(
        await this.teacherView(
          this.prisma,
          teacher.id,
          planId,
          rows.filter((r) => r.planId === planId),
        ),
      );
    }
    return result.sort(
      (a, b) => b.term.localeCompare(a.term) || a.branchName.localeCompare(b.branchName),
    );
  }

  async reply(
    user: AuthUser,
    planId: string,
    dto: TeacherPlanReplyDto,
  ): Promise<TeacherPlanScheduleDto> {
    const teacher = await this.linkedTeacher(user);
    if (!teacher) {
      throw new ForbiddenException({ code: ErrorCode.FORBIDDEN, message: '帳號沒有關聯講師資料' });
    }
    return this.prisma.$transaction(async (tx) => {
      const entries = await this.entries(tx, { teacherId: teacher.id, class: { planId } });
      if (entries.length === 0) throw notFound('找不到這個課表版本');
      const view = await this.teacherView(tx, teacher.id, planId, entries);
      if (!view.canReply) throw conflict('目前不是講師校稿階段，不能回覆');
      const now = new Date();
      await tx.planTeacherReview.upsert({
        where: { planId_teacherId: { planId, teacherId: teacher.id } },
        create: { planId, teacherId: teacher.id, reply: dto.reply.trim(), repliedAt: now },
        update: { reply: dto.reply.trim(), repliedAt: now },
      });
      return this.teacherView(tx, teacher.id, planId, entries);
    });
  }

  // ───────────── 內部 ─────────────

  private async teacherView(
    db: Prisma.TransactionClient,
    teacherId: string,
    planId: string,
    entries: PlanScheduleEntryDto[],
  ): Promise<TeacherPlanScheduleDto> {
    const plan = await db.schedulePlan.findUniqueOrThrow({
      where: { id: planId },
      include: { branch: { select: { name: true } } },
    });
    const reviews = await db.planTeamReview.findMany({
      where: { planId, team: { members: { some: { teacherId } } } },
    });
    const opened = reviews.some((r) => r.teacherReviewOpenedAt !== null);
    const view =
      plan.status === 'FINALIZED'
        ? 'FINALIZED'
        : plan.status === 'TEAM_REVIEW' && opened
          ? 'REVIEWING'
          : 'DRAFTING';
    const reply =
      view === 'DRAFTING'
        ? null
        : await db.planTeacherReview.findUnique({
            where: { planId_teacherId: { planId, teacherId } },
          });
    return {
      planId,
      term: plan.term,
      branchName: plan.branch.name,
      view,
      entries: view === 'DRAFTING' ? [] : entries,
      reply: reply?.reply ?? null,
      repliedAt: reply?.repliedAt.toISOString() ?? null,
      canReply:
        view === 'REVIEWING' &&
        reviews.some((r) => r.teacherReviewOpenedAt !== null && r.completedAt === null),
    };
  }

  private async summary(
    db: Prisma.TransactionClient,
    planId: string,
    teamId: string,
  ): Promise<TeamPlanReviewDto> {
    await this.findTeamReview(db, teamId, planId);
    const plan = await this.plans.find(db, planId);
    const [review] = await this.plans.teamReviews(db, planId, teamId);
    const classCount = await db.class.count({ where: { planId } });
    return {
      plan: {
        id: plan.id,
        branchId: plan.branchId,
        branchName: plan.branch.name,
        term: plan.term,
        name: plan.name,
        status: plan.status,
        previousPlanId: plan.previousPlanId,
        finalizedAt: plan.finalizedAt?.toISOString() ?? null,
        createdAt: plan.createdAt.toISOString(),
        classCount,
      },
      review: review!,
    };
  }

  private async findTeamReview(db: Prisma.TransactionClient, teamId: string, planId: string) {
    const review = await db.planTeamReview.findUnique({
      where: { planId_teamId: { planId, teamId } },
      include: { plan: { select: { status: true, branchId: true } } },
    });
    if (!review) throw notFound('找不到這個團隊的校稿');
    return review;
  }

  private updateReview(
    teamId: string,
    planId: string,
    action: string,
    apply: (
      tx: Prisma.TransactionClient,
      review: Awaited<ReturnType<PlanReviewsService['findTeamReview']>>,
    ) => Promise<void>,
  ): Promise<TeamPlanReviewDto> {
    return this.prisma.$transaction(async (tx) => {
      const review = await this.findTeamReview(tx, teamId, planId);
      if (review.plan.status !== 'TEAM_REVIEW') throw conflict('課表版本不在團隊校稿階段');
      if (review.completedAt) throw conflict('團隊已完成校稿');
      await apply(tx, review);
      await this.audit.record(
        {
          action,
          entity: 'plan_team_reviews',
          entityId: `${planId}:${teamId}`,
          branchId: review.plan.branchId,
        },
        tx,
      );
      return this.summary(tx, planId, teamId);
    });
  }

  private async linkedTeacher(user: AuthUser) {
    return this.prisma.teacher.findUnique({ where: { userId: user.id }, select: { id: true } });
  }

  private async entries(
    db: Prisma.TransactionClient,
    where: Prisma.ClassScheduleWhereInput,
  ): Promise<PlanScheduleEntryDto[]> {
    const rows = await db.classSchedule.findMany({
      where,
      include: entryInclude,
      orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }],
    });
    return rows.map(toEntry);
  }
}

function toEntry(r: EntryRow): PlanScheduleEntryDto {
  return {
    planId: r.class.planId!,
    branchName: r.class.branch.name,
    classId: r.class.id,
    classCode: r.class.code,
    className: r.class.name,
    grade: r.class.grade,
    weekday: r.weekday,
    startMinute: r.startMinute,
    endMinute: r.endMinute,
    teacherId: r.teacherId,
    teacherName: r.teacher.stageName ?? r.teacher.name,
    classroomName: r.classroom?.name ?? null,
    effectiveFrom: formatDateOnly(r.effectiveFrom),
    effectiveTo: r.effectiveTo ? formatDateOnly(r.effectiveTo) : null,
  };
}
