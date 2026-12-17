import { Injectable } from '@nestjs/common';
import type { Prisma, SchedulePlanStatus } from '@erp/db';
import type { AuthUser } from '../../common/auth/auth-user';
import { AuditService } from '../../core/audit.service';
import { ClassesService, type ClassInfo } from '../../core/classes.service';
import { ClassroomsService } from '../../core/classrooms.service';
import { PrismaService } from '../../prisma/prisma.service';
import { dateOnly, formatDateOnly } from '../shared/dates';
import { conflict, notFound, unprocessable } from '../shared/errors';
import type {
  CreatePlanCommentDto,
  CreateSchedulePlanDto,
  PlanCommentDto,
  PlanTeamReviewDto,
  ReplacePreferencesDto,
  SchedulePlanDetailDto,
  SchedulePlanDto,
  SchedulePlanListQueryDto,
  UpdateSchedulePlanDto,
  UpgradeResultDto,
  UpgradeSchedulePlanDto,
} from './plans.dto';
import { findDatedRoomShortages } from './room-shortages';

const STATUS_LABEL: Record<SchedulePlanStatus, string> = {
  DRAFTING: '排課中',
  BRANCH_REVIEW: '班部校稿',
  TEAM_REVIEW: '團隊校稿',
  FINALIZED: '定稿',
};

const withBranch = { branch: { select: { name: true } } } as const;
type PlanWithBranch = Prisma.SchedulePlanGetPayload<{ include: typeof withBranch }>;

/** 升級時班級名稱的年級字樣：國一 → 國二、高二 → 高三 */
const GRADE_WORDS = ['一', '二', '三'];

/**
 * 課表版本與校稿流程（一間分校一學期一份）。
 *
 * 狀態：DRAFTING（排課中）→ BRANCH_REVIEW（班部校稿）→ TEAM_REVIEW（團隊校稿）→ FINALIZED（定稿）。
 * - 排課中：只有總部可以編輯版本內的班級與排課規則。
 * - 校稿中：任何人都不能改排課（資料庫 trigger 擋下，409 PLAN_LOCKED），只能寫署名的校稿意見；
 *   要修改時由總部退回排課中。
 * - 進入團隊校稿時，為每個有講師排在版本中的團隊建立一筆團隊校稿；全部完成才能定稿。
 * - 定稿後才能展開課堂（sessions generate）。
 */
@Injectable()
export class PlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly classes: ClassesService,
    private readonly classrooms: ClassroomsService,
  ) {}

  // ───────────── 查詢 ─────────────

  async list(branchId: string, query: SchedulePlanListQueryDto): Promise<SchedulePlanDto[]> {
    const plans = await this.prisma.schedulePlan.findMany({
      where: { branchId, ...(query.status ? { status: query.status } : {}) },
      include: withBranch,
      orderBy: [{ term: 'desc' }],
    });
    const counts = await this.classes.countByPlans(plans.map((p) => p.id));
    return plans.map((p) => toPlanDto(p, counts.get(p.id) ?? 0));
  }

  /** 版本詳細資料：意願表、校稿意見、團隊校稿狀況、教室不足的時段。 */
  async get(branchId: string, id: string): Promise<SchedulePlanDetailDto> {
    return this.detail(this.prisma, await this.find(this.prisma, id, branchId));
  }

  // ───────────── 總部：建立與流程 ─────────────

  async create(dto: CreateSchedulePlanDto): Promise<SchedulePlanDetailDto> {
    return this.prisma.$transaction(async (tx) => {
      const branch = await tx.branch.findUnique({ where: { id: dto.branchId } });
      if (!branch) throw notFound('找不到這間分校');
      const plan = await tx.schedulePlan.create({
        data: { branchId: dto.branchId, term: dto.term, name: dto.name },
        include: withBranch,
      });
      await this.audit.record(
        {
          action: 'create',
          entity: 'schedule_plans',
          entityId: plan.id,
          branchId: plan.branchId,
          after: { term: plan.term, name: plan.name },
        },
        tx,
      );
      return this.detail(tx, plan);
    });
  }

  async rename(id: string, dto: UpdateSchedulePlanDto): Promise<SchedulePlanDetailDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.find(tx, id);
      const plan = await tx.schedulePlan.update({
        where: { id },
        data: { name: dto.name },
        include: withBranch,
      });
      await this.audit.record(
        {
          action: 'update',
          entity: 'schedule_plans',
          entityId: id,
          branchId: plan.branchId,
          before: { name: before.name },
          after: { name: plan.name },
        },
        tx,
      );
      return this.detail(tx, plan);
    });
  }

  /** 只能刪除排課中、且沒有班級的版本。 */
  async remove(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const plan = await this.find(tx, id);
      if (plan.status !== 'DRAFTING') throw conflict('只能刪除排課中的課表版本');
      const count = (await this.classes.countByPlans([id], tx)).get(id) ?? 0;
      if (count > 0) throw conflict('課表版本內還有班級，請先移出或刪除', { classCount: count });
      await tx.schedulePlan.delete({ where: { id } });
      await this.audit.record(
        {
          action: 'delete',
          entity: 'schedule_plans',
          entityId: id,
          branchId: plan.branchId,
          before: { term: plan.term, name: plan.name },
        },
        tx,
      );
    });
  }

  /** 排課中 → 班部校稿 */
  submitBranchReview(id: string): Promise<SchedulePlanDetailDto> {
    return this.transition(id, ['DRAFTING'], 'BRANCH_REVIEW', async (tx) => {
      const count = (await this.classes.countByPlans([id], tx)).get(id) ?? 0;
      if (count === 0) throw unprocessable('課表版本內還沒有班級');
    });
  }

  /** 班部校稿 → 團隊校稿：為每個有講師排在版本中的團隊建立團隊校稿。 */
  submitTeamReview(id: string): Promise<SchedulePlanDetailDto> {
    return this.transition(id, ['BRANCH_REVIEW'], 'TEAM_REVIEW', async (tx) => {
      const teacherIds = await this.planTeacherIds(tx, id);
      const members = await tx.teamMember.findMany({
        where: { teacherId: { in: teacherIds }, team: { active: true } },
        select: { teamId: true },
      });
      const teamIds = [...new Set(members.map((m) => m.teamId))];
      await tx.planTeamReview.deleteMany({ where: { planId: id } });
      await tx.planTeamReview.createMany({
        data: teamIds.map((teamId) => ({ planId: id, teamId })),
      });
    });
  }

  /** 團隊校稿 → 定稿：所有團隊都要勾選校稿完成。 */
  finalize(id: string): Promise<SchedulePlanDetailDto> {
    return this.transition(id, ['TEAM_REVIEW'], 'FINALIZED', async (tx) => {
      const pending = await tx.planTeamReview.findMany({
        where: { planId: id, completedAt: null },
        select: { team: { select: { name: true } } },
      });
      if (pending.length > 0) {
        throw conflict(`還有團隊尚未完成校稿：${pending.map((p) => p.team.name).join('、')}`, {
          pendingTeams: pending.map((p) => p.team.name),
        });
      }
    });
  }

  /** 校稿中退回排課中，以便修改；團隊校稿紀錄與講師回覆一併清除，下次送團隊校稿時重建。 */
  reopen(id: string): Promise<SchedulePlanDetailDto> {
    return this.transition(id, ['BRANCH_REVIEW', 'TEAM_REVIEW'], 'DRAFTING', async (tx) => {
      await tx.planTeamReview.deleteMany({ where: { planId: id } });
      await tx.planTeacherReview.deleteMany({ where: { planId: id } });
    });
  }

  /**
   * 學年升級：從已定稿的版本建立下一學年的版本（排課中）。
   * 國三、高三的班級不複製；其餘年級 +1，沿用學期結束時仍有效的排課規則（從新開班日起生效）。
   * 老師或教室已停用、落在不營業時段的規則不複製，由總部在新版本排課中補排。
   * 沒有設定年級的班級不複製。學生結轉另外處理。
   */
  async upgrade(id: string, dto: UpgradeSchedulePlanDto): Promise<UpgradeResultDto> {
    return this.prisma.$transaction(async (tx) => {
      const source = await this.find(tx, id);
      if (source.status !== 'FINALIZED') throw conflict('只有定稿的課表版本可以升級');
      if (dto.termStart > dto.termEnd) throw unprocessable('結業日不能早於開班日');
      const plan = await tx.schedulePlan.create({
        data: {
          branchId: source.branchId,
          term: dto.term,
          name: dto.name,
          previousPlanId: source.id,
        },
        include: withBranch,
      });

      let copied = 0;
      let graduated = 0;
      let skipped = 0;
      let skippedRules = 0;
      for (const klass of await this.classes.listInPlan(source.id, tx)) {
        if (klass.grade === null) {
          skipped++;
          continue;
        }
        if (klass.grade >= 3) {
          graduated++;
          continue;
        }
        const next = await this.classes.createUpgraded(tx, klass, {
          planId: plan.id,
          code: upgradeCode(klass.code, source.term, dto.term),
          name: upgradeName(klass),
          courseId: dto.courseMap?.[klass.courseId] ?? klass.courseId,
          termStart: dto.termStart,
          termEnd: dto.termEnd,
          grade: klass.grade + 1,
        });
        // 只複製學期結束時仍有效的規則；老師或教室已停用、落在不營業時段的規則不複製
        const rules = await tx.classSchedule.findMany({
          where: {
            classId: klass.id,
            OR: [{ effectiveTo: null }, { effectiveTo: { gte: dateOnly(klass.termEnd) } }],
          },
          include: {
            teacher: { select: { active: true } },
            classroom: { select: { active: true } },
          },
        });
        const usable = [];
        for (const r of rules) {
          const closed = await tx.branchClosedSlot.count({
            where: {
              branchId: source.branchId,
              weekday: r.weekday,
              startMinute: { lt: r.endMinute },
              endMinute: { gt: r.startMinute },
            },
          });
          if (!r.teacher.active || r.classroom?.active === false || closed > 0) skippedRules++;
          else usable.push(r);
        }
        if (usable.length > 0) {
          await tx.classSchedule.createMany({
            data: usable.map((r) => ({
              classId: next.id,
              weekday: r.weekday,
              startMinute: r.startMinute,
              endMinute: r.endMinute,
              teacherId: r.teacherId,
              classroomId: r.classroomId,
              effectiveFrom: dateOnly(dto.termStart),
              effectiveTo: null,
            })),
          });
        }
        copied++;
      }
      await this.audit.record(
        {
          action: 'upgrade',
          entity: 'schedule_plans',
          entityId: plan.id,
          branchId: plan.branchId,
          after: { from: source.id, term: plan.term, copied, graduated, skipped, skippedRules },
        },
        tx,
      );
      return {
        plan: toPlanDto(plan, copied),
        copiedClasses: copied,
        graduatedClasses: graduated,
        skippedClasses: skipped,
        skippedRules,
      };
    });
  }

  // ───────────── 分校：意願表與意見 ─────────────

  /** 整張排課意願表替換；只能在排課中填寫。 */
  async replacePreferences(
    branchId: string,
    id: string,
    dto: ReplacePreferencesDto,
  ): Promise<SchedulePlanDetailDto> {
    return this.prisma.$transaction(async (tx) => {
      const plan = await this.find(tx, id, branchId);
      if (plan.status !== 'DRAFTING') throw conflict('課表版本已送出校稿，不能修改排課意願');
      const keys = new Set(dto.items.map((i) => `${i.weekday}-${i.dayPart}`));
      if (keys.size !== dto.items.length) throw unprocessable('同一個時段只能填一次');
      await tx.schedulePreference.deleteMany({ where: { planId: id } });
      await tx.schedulePreference.createMany({
        data: dto.items.map((i) => ({
          planId: id,
          weekday: i.weekday,
          dayPart: i.dayPart,
          willing: i.willing,
          note: i.note?.trim() || null,
        })),
      });
      await this.audit.record(
        {
          action: 'update_preferences',
          entity: 'schedule_plans',
          entityId: id,
          branchId: plan.branchId,
          after: dto.items,
        },
        tx,
      );
      return this.detail(tx, plan);
    });
  }

  /**
   * 署名寫校稿意見：只能在班部校稿、團隊校稿階段。
   * branchId 為 null 表示由團隊負責人透過團隊 API 呼叫（已確認團隊與版本相關）。
   */
  async addComment(
    id: string,
    author: AuthUser,
    dto: CreatePlanCommentDto,
    branchId: string | null,
  ): Promise<PlanCommentDto> {
    return this.prisma.$transaction(async (tx) => {
      const plan = await this.find(tx, id, branchId ?? undefined);
      if (plan.status !== 'BRANCH_REVIEW' && plan.status !== 'TEAM_REVIEW') {
        throw conflict(`課表版本目前為「${STATUS_LABEL[plan.status]}」，只有校稿階段可以寫意見`);
      }
      const comment = await tx.planComment.create({
        data: { planId: id, authorId: author.id, stage: plan.status, body: dto.body.trim() },
        include: { author: { select: { name: true } } },
      });
      return toCommentDto(comment);
    });
  }

  // ───────────── 內部 ─────────────

  /** 版本內有排課的講師 ID。 */
  async planTeacherIds(db: Prisma.TransactionClient, planId: string): Promise<string[]> {
    const rows = await db.classSchedule.findMany({
      where: { class: { planId } },
      select: { teacherId: true },
      distinct: ['teacherId'],
    });
    return rows.map((r) => r.teacherId);
  }

  async find(db: Prisma.TransactionClient, id: string, branchId?: string): Promise<PlanWithBranch> {
    const plan = await db.schedulePlan.findFirst({
      where: { id, ...(branchId ? { branchId } : {}) },
      include: withBranch,
    });
    if (!plan) throw notFound('找不到這個課表版本');
    return plan;
  }

  private transition(
    id: string,
    from: SchedulePlanStatus[],
    to: SchedulePlanStatus,
    check: (tx: Prisma.TransactionClient) => Promise<void>,
  ): Promise<SchedulePlanDetailDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.find(tx, id);
      if (!from.includes(before.status)) {
        throw conflict(
          `課表版本目前為「${STATUS_LABEL[before.status]}」，不能改為「${STATUS_LABEL[to]}」`,
          { status: before.status },
        );
      }
      await check(tx);
      // 以狀態作為條件更新，避免兩個請求同時變更狀態
      const { count } = await tx.schedulePlan.updateMany({
        where: { id, status: before.status },
        data: { status: to, finalizedAt: to === 'FINALIZED' ? new Date() : null },
      });
      if (count === 0) throw conflict('課表版本狀態已被變更，請重新整理');
      await this.audit.record(
        {
          action: 'transition',
          entity: 'schedule_plans',
          entityId: id,
          branchId: before.branchId,
          before: { status: before.status },
          after: { status: to },
        },
        tx,
      );
      return this.detail(tx, await this.find(tx, id));
    });
  }

  private async detail(
    db: Prisma.TransactionClient,
    plan: PlanWithBranch,
  ): Promise<SchedulePlanDetailDto> {
    // 交易內的查詢必須依序執行（pg 不支援同一連線並行查詢）
    const classes = await this.classes.listInPlan(plan.id, db);
    const preferences = await db.schedulePreference.findMany({
      where: { planId: plan.id },
      orderBy: [{ weekday: 'asc' }, { dayPart: 'asc' }],
    });
    const comments = await db.planComment.findMany({
      where: { planId: plan.id },
      include: { author: { select: { name: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const teamReviews = await this.teamReviews(db, plan.id);
    const rooms = await this.classrooms.activeCount(plan.branchId, db);
    const slots = await db.classSchedule.findMany({
      where: { classId: { in: classes.map((c) => c.id) } },
      select: {
        weekday: true,
        startMinute: true,
        endMinute: true,
        effectiveFrom: true,
        effectiveTo: true,
        teacher: { select: { id: true, name: true, stageName: true } },
      },
    });
    const teachers = new Map(
      slots.map((s) => [s.teacher.id, s.teacher.stageName ?? s.teacher.name] as const),
    );
    return {
      ...toPlanDto(plan, classes.length),
      preferences: preferences.map((p) => ({
        weekday: p.weekday,
        dayPart: p.dayPart,
        willing: p.willing,
        note: p.note,
      })),
      comments: comments.map(toCommentDto),
      teamReviews,
      roomShortages: findDatedRoomShortages(
        slots.map((s) => ({
          ...s,
          effectiveFrom: formatDateOnly(s.effectiveFrom),
          effectiveTo: s.effectiveTo ? formatDateOnly(s.effectiveTo) : null,
        })),
        rooms,
      ),
      teachers: [...teachers]
        .map(([teacherId, name]) => ({ teacherId, name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant')),
    };
  }

  /** 版本的團隊校稿狀況，含各團隊排在版本中的講師與回覆。 */
  async teamReviews(
    db: Prisma.TransactionClient,
    planId: string,
    teamId?: string,
  ): Promise<PlanTeamReviewDto[]> {
    const reviews = await db.planTeamReview.findMany({
      where: { planId, ...(teamId ? { teamId } : {}) },
      include: {
        team: { select: { name: true, leader: { select: { name: true } } } },
        completedBy: { select: { name: true } },
      },
      orderBy: { team: { name: 'asc' } },
    });
    if (reviews.length === 0) return [];
    const teacherIds = await this.planTeacherIds(db, planId);
    const members = await db.teamMember.findMany({
      where: { teamId: { in: reviews.map((r) => r.teamId) }, teacherId: { in: teacherIds } },
      include: { teacher: { select: { name: true, stageName: true } } },
    });
    const replies = await db.planTeacherReview.findMany({
      where: { planId, teacherId: { in: teacherIds } },
    });
    const replyOf = new Map(replies.map((r) => [r.teacherId, r]));
    return reviews.map((r) => ({
      teamId: r.teamId,
      teamName: r.team.name,
      leaderName: r.team.leader?.name ?? null,
      teacherReviewOpenedAt: r.teacherReviewOpenedAt?.toISOString() ?? null,
      completedAt: r.completedAt?.toISOString() ?? null,
      completedByName: r.completedBy?.name ?? null,
      note: r.note,
      teachers: members
        .filter((m) => m.teamId === r.teamId)
        .map((m) => {
          const reply = replyOf.get(m.teacherId);
          return {
            teacherId: m.teacherId,
            teacherName: m.teacher.stageName ?? m.teacher.name,
            reply: reply?.reply ?? null,
            repliedAt: reply?.repliedAt.toISOString() ?? null,
          };
        })
        .sort((a, b) => a.teacherName.localeCompare(b.teacherName, 'zh-Hant')),
    }));
  }
}

function toPlanDto(p: PlanWithBranch, classCount: number): SchedulePlanDto {
  return {
    id: p.id,
    branchId: p.branchId,
    branchName: p.branch.name,
    term: p.term,
    name: p.name,
    status: p.status,
    previousPlanId: p.previousPlanId,
    finalizedAt: p.finalizedAt?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
    classCount,
  };
}

function toCommentDto(
  c: Prisma.PlanCommentGetPayload<{ include: { author: { select: { name: true } } } }>,
): PlanCommentDto {
  return {
    id: c.id,
    authorId: c.authorId,
    authorName: c.author.name,
    stage: c.stage,
    body: c.body,
    createdAt: c.createdAt.toISOString(),
  };
}

/** 班級代碼：以舊學期代碼開頭時換成新學期，否則在前面加上新學期。 */
export function upgradeCode(code: string, fromTerm: string, toTerm: string): string {
  const next = code.startsWith(fromTerm)
    ? toTerm + code.slice(fromTerm.length)
    : `${toTerm}-${code}`;
  return next.slice(0, 50);
}

/** 班級名稱中的年級字樣升一級（國一 → 國二、高二 → 高三）。 */
export function upgradeName(klass: Pick<ClassInfo, 'name' | 'grade' | 'schoolLevel'>): string {
  if (klass.grade === null || klass.grade >= 3) return klass.name;
  const prefix = klass.schoolLevel === 'SENIOR' ? '高' : '國';
  return klass.name.replace(
    prefix + GRADE_WORDS[klass.grade - 1]!,
    prefix + GRADE_WORDS[klass.grade]!,
  );
}
