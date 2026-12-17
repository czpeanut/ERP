import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { type Class, ClassStatus, type Prisma, type SchoolLevel } from '@erp/db';
import { ErrorCode } from '@erp/shared';
import { type Page, pageArgs, toPage } from '../../common/http/pagination';
import { type AuthUser, isHqAdmin } from '../../common/auth/auth-user';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { fromDbDate, toDbDate } from '../shared/dates';
import { notFound } from '../shared/not-found';
import type { ClassDto, ClassListQueryDto, CreateClassDto, UpdateClassDto } from './classes.dto';

/** 給其他模組使用的班級資料（日期為台北日期字串）。 */
export interface ClassInfo {
  id: string;
  branchId: string;
  courseId: string;
  code: string;
  name: string;
  termStart: string;
  termEnd: string;
  totalSessions: number;
  capacity: number;
  status: ClassStatus;
  /** 所屬課表版本；有值時排課受校稿流程鎖定 */
  planId: string | null;
  schoolLevel: SchoolLevel | null;
  grade: number | null;
  previousClassId: string | null;
}

const withCourse = { course: { select: { id: true, code: true, name: true } } } as const;
type ClassWithCourse = Prisma.ClassGetPayload<{ include: typeof withCourse }>;

/**
 * 班級屬於分校；所有查詢都以 branchId 過濾。
 * 狀態流轉：PLANNED → OPEN → CLOSED。CLOSED 後不可再報名、不可修改。
 *
 * 其他模組（帳務、排課）透過 `../core/classes.service` 使用 findInBranch / assertEnrollable。
 */
@Injectable()
export class ClassesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ───────────── 給其他模組使用 ─────────────

  /** 取得分校內的班級；不存在或不屬於該分校時丟出 404。可傳入目前的交易。 */
  async findInBranch(
    branchId: string,
    classId: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<ClassInfo> {
    return toClassInfo(await this.find(db, branchId, classId));
  }

  /** 確認班級可以報名（存在於該分校且為開課中 OPEN），否則丟出 404／409。 */
  async assertEnrollable(
    branchId: string,
    classId: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<ClassInfo> {
    const klass = await this.findInBranch(branchId, classId, db);
    if (klass.status !== ClassStatus.OPEN) {
      throw new ConflictException({
        code: ErrorCode.CONFLICT,
        message:
          klass.status === ClassStatus.CLOSED ? '班級已結業，不能報名' : '班級尚未開班，不能報名',
        details: { status: klass.status },
      });
    }
    return klass;
  }

  /**
   * 班級代碼與名稱（id → { code, name }），給課表回應使用。指定 branchId 時只查該分校的班級；
   * 老師的跨分校課表可省略 branchId。不存在的 ID 不出現在結果中。
   */
  async namesByIds(
    ids: string[],
    opts: { branchId?: string; db?: Prisma.TransactionClient } = {},
  ): Promise<Map<string, { code: string; name: string }>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const rows = await (opts.db ?? this.prisma).class.findMany({
      where: { id: { in: unique }, ...(opts.branchId ? { branchId: opts.branchId } : {}) },
      select: { id: true, code: true, name: true },
    });
    return new Map(rows.map((r) => [r.id, { code: r.code, name: r.name }]));
  }

  /** 課表版本內的班級（依代碼排序）。 */
  async listInPlan(
    planId: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<ClassInfo[]> {
    const rows = await db.class.findMany({ where: { planId }, orderBy: { code: 'asc' } });
    return rows.map(toClassInfo);
  }

  /** 各課表版本的班級數（planId → 數量）。 */
  async countByPlans(
    planIds: string[],
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<Map<string, number>> {
    if (planIds.length === 0) return new Map();
    const groups = await db.class.groupBy({
      by: ['planId'],
      where: { planId: { in: planIds } },
      _count: { _all: true },
    });
    return new Map(groups.map((g) => [g.planId!, g._count._all]));
  }

  /**
   * 學年升級：依來源班級建立下一學年的班級（狀態 PLANNED，不含報名），記錄 previousClassId。
   * 由排課模組的升級流程在同一個交易內呼叫。
   */
  async createUpgraded(
    tx: Prisma.TransactionClient,
    source: ClassInfo,
    target: {
      planId: string;
      code: string;
      name: string;
      courseId: string;
      termStart: string;
      termEnd: string;
      grade: number;
    },
  ): Promise<ClassInfo> {
    assertTerm(target.termStart, target.termEnd);
    if (target.courseId !== source.courseId) await this.assertCourseActive(tx, target.courseId);
    const klass = await tx.class.create({
      data: {
        branchId: source.branchId,
        courseId: target.courseId,
        code: target.code,
        name: target.name,
        termStart: toDbDate(target.termStart),
        termEnd: toDbDate(target.termEnd),
        totalSessions: source.totalSessions,
        capacity: source.capacity,
        planId: target.planId,
        schoolLevel: source.schoolLevel,
        grade: target.grade,
        previousClassId: source.id,
      },
    });
    await this.audit.record(
      { action: 'upgrade', entity: 'classes', entityId: klass.id, after: auditView(klass) },
      tx,
    );
    return toClassInfo(klass);
  }

  // ───────────── API ─────────────

  async list(branchId: string, query: ClassListQueryDto): Promise<Page<ClassDto>> {
    const where: Prisma.ClassWhereInput = {
      branchId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.courseId ? { courseId: query.courseId } : {}),
      ...(query.planId ? { planId: query.planId } : {}),
      ...(query.q
        ? {
            OR: [
              { code: { contains: query.q, mode: 'insensitive' } },
              { name: { contains: query.q } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.class.findMany({
        where,
        include: withCourse,
        orderBy: [{ termStart: 'desc' }, { code: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.class.count({ where }),
    ]);
    const counts = await this.activeCounts(
      this.prisma,
      rows.map((r) => r.id),
    );
    return toPage(
      rows.map((r) => toClassDto(r, counts.get(r.id) ?? 0)),
      total,
      query,
    );
  }

  async get(branchId: string, id: string): Promise<ClassDto> {
    const klass = await this.find(this.prisma, branchId, id);
    return toClassDto(klass, await this.activeCount(this.prisma, id));
  }

  create(branchId: string, dto: CreateClassDto, actor?: AuthUser): Promise<ClassDto> {
    assertTerm(dto.termStart, dto.termEnd);
    assertPlanEditor(actor, dto.planId);
    return this.prisma.$transaction(async (tx) => {
      await this.assertCourseActive(tx, dto.courseId);
      const klass = await tx.class.create({
        data: {
          branchId,
          courseId: dto.courseId,
          code: dto.code,
          name: dto.name,
          termStart: toDbDate(dto.termStart),
          termEnd: toDbDate(dto.termEnd),
          totalSessions: dto.totalSessions,
          capacity: dto.capacity,
          planId: dto.planId ?? null,
          schoolLevel: dto.schoolLevel ?? null,
          grade: dto.grade ?? null,
        },
        include: withCourse,
      });
      await this.audit.record(
        { action: 'create', entity: 'classes', entityId: klass.id, after: auditView(klass) },
        tx,
      );
      return toClassDto(klass, 0);
    });
  }

  update(branchId: string, id: string, dto: UpdateClassDto, actor?: AuthUser): Promise<ClassDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.find(tx, branchId, id);
      assertPlanEditor(actor, before.planId, dto.planId);
      if (before.status === ClassStatus.CLOSED) {
        throw new ConflictException({ code: ErrorCode.CONFLICT, message: '班級已結業，不能修改' });
      }
      assertTerm(
        dto.termStart ?? fromDbDate(before.termStart),
        dto.termEnd ?? fromDbDate(before.termEnd),
      );

      const courseChanged = dto.courseId !== undefined && dto.courseId !== before.courseId;
      const sessionsChanged =
        dto.totalSessions !== undefined && dto.totalSessions !== before.totalSessions;
      if (courseChanged || sessionsChanged) {
        const enrollments = await tx.enrollment.count({ where: { classId: id } });
        if (enrollments > 0) {
          throw new ConflictException({
            code: ErrorCode.CONFLICT,
            message: '班級已有報名紀錄，不能修改課程或總堂數',
          });
        }
      }
      if (courseChanged) await this.assertCourseActive(tx, dto.courseId!);

      const active = await this.activeCount(tx, id);
      if (dto.capacity !== undefined && dto.capacity < active) {
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: `人數上限不能低於目前在讀人數（${active} 人）`,
          details: { activeEnrollmentCount: active },
        });
      }

      const after = await tx.class.update({
        where: { id },
        data: {
          courseId: dto.courseId,
          code: dto.code,
          name: dto.name,
          termStart: dto.termStart !== undefined ? toDbDate(dto.termStart) : undefined,
          termEnd: dto.termEnd !== undefined ? toDbDate(dto.termEnd) : undefined,
          totalSessions: dto.totalSessions,
          capacity: dto.capacity,
          planId: dto.planId,
          schoolLevel: dto.schoolLevel,
          grade: dto.grade,
        },
        include: withCourse,
      });
      await this.audit.record(
        {
          action: 'update',
          entity: 'classes',
          entityId: id,
          before: auditView(before),
          after: auditView(after),
        },
        tx,
      );
      return toClassDto(after, active);
    });
  }

  /** PLANNED → OPEN */
  open(branchId: string, id: string): Promise<ClassDto> {
    return this.transition(branchId, id, ClassStatus.PLANNED, ClassStatus.OPEN, 'open');
  }

  /** OPEN → CLOSED。結業後不可再報名、不可修改。 */
  close(branchId: string, id: string): Promise<ClassDto> {
    return this.transition(branchId, id, ClassStatus.OPEN, ClassStatus.CLOSED, 'close');
  }

  /**
   * 刪除班級：只限尚未開班（PLANNED）且沒有任何報名紀錄。
   * 已設定收費方案或排課的班級，資料庫外鍵會擋下（422）。
   */
  remove(branchId: string, id: string, actor?: AuthUser): Promise<void> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.find(tx, branchId, id);
      assertPlanEditor(actor, before.planId);
      if (before.status !== ClassStatus.PLANNED) {
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: '只能刪除尚未開班的班級',
        });
      }
      if ((await tx.enrollment.count({ where: { classId: id } })) > 0) {
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: '班級已有報名紀錄，不能刪除',
        });
      }
      await tx.class.delete({ where: { id } });
      await this.audit.record(
        { action: 'delete', entity: 'classes', entityId: id, before: auditView(before) },
        tx,
      );
    });
  }

  // ───────────── 內部 ─────────────

  private transition(
    branchId: string,
    id: string,
    from: ClassStatus,
    to: ClassStatus,
    action: string,
  ): Promise<ClassDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.find(tx, branchId, id);
      if (before.status !== from) {
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: `班級目前狀態為 ${statusLabel[before.status]}，不能${actionLabel[to]}`,
          details: { status: before.status },
        });
      }
      // 以狀態作為條件更新，避免兩個請求同時變更狀態。
      const { count } = await tx.class.updateMany({
        where: { id, branchId, status: from },
        data: { status: to },
      });
      if (count === 0) {
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: '班級狀態已被變更，請重新整理',
        });
      }
      const after = await this.find(tx, branchId, id);
      await this.audit.record(
        {
          action,
          entity: 'classes',
          entityId: id,
          before: { status: from },
          after: { status: to },
        },
        tx,
      );
      return toClassDto(after, await this.activeCount(tx, id));
    });
  }

  private async find(
    db: Prisma.TransactionClient,
    branchId: string,
    id: string,
  ): Promise<ClassWithCourse> {
    const klass = await db.class.findFirst({ where: { id, branchId }, include: withCourse });
    if (!klass) throw notFound('找不到這個班級');
    return klass;
  }

  private async assertCourseActive(db: Prisma.TransactionClient, courseId: string) {
    const course = await db.course.findUnique({
      where: { id: courseId },
      select: { active: true },
    });
    if (!course) throw notFound('找不到這門課程');
    if (!course.active) {
      throw new UnprocessableEntityException({
        code: ErrorCode.CONSTRAINT_VIOLATION,
        message: '課程已停用，不能用來開班',
      });
    }
  }

  private async activeCount(db: Prisma.TransactionClient, classId: string): Promise<number> {
    return db.enrollment.count({ where: { classId, status: 'ACTIVE' } });
  }

  private async activeCounts(
    db: Prisma.TransactionClient,
    classIds: string[],
  ): Promise<Map<string, number>> {
    if (classIds.length === 0) return new Map();
    const groups = await db.enrollment.groupBy({
      by: ['classId'],
      where: { classId: { in: classIds }, status: 'ACTIVE' },
      _count: { _all: true },
    });
    return new Map(groups.map((g) => [g.classId, g._count._all]));
  }
}

const statusLabel: Record<ClassStatus, string> = {
  PLANNED: '籌備中',
  OPEN: '開課中',
  CLOSED: '已結業',
};
const actionLabel: Record<ClassStatus, string> = {
  PLANNED: '改為籌備中',
  OPEN: '開班',
  CLOSED: '結業',
};

/**
 * 課表版本內的班級只有總部可以新增、修改、刪除（分校端只能在校稿階段寫意見）。
 * 版本送出校稿後連總部也不能改，由資料庫 trigger 擋下（409 PLAN_LOCKED）。
 * 未傳 actor 表示由系統內部呼叫，不檢查。
 */
function assertPlanEditor(actor: AuthUser | undefined, ...planIds: (string | null | undefined)[]) {
  if (!actor || isHqAdmin(actor)) return;
  if (planIds.some((p) => p)) {
    throw new ForbiddenException({
      code: ErrorCode.FORBIDDEN,
      message: '課表版本內的班級由總部排課，分校不能修改',
    });
  }
}

function assertTerm(termStart: string, termEnd: string) {
  if (termStart > termEnd) {
    throw new UnprocessableEntityException({
      code: ErrorCode.CONSTRAINT_VIOLATION,
      message: '結業日不能早於開班日',
    });
  }
}

function toClassInfo(c: Class): ClassInfo {
  return {
    id: c.id,
    branchId: c.branchId,
    courseId: c.courseId,
    code: c.code,
    name: c.name,
    termStart: fromDbDate(c.termStart),
    termEnd: fromDbDate(c.termEnd),
    totalSessions: c.totalSessions,
    capacity: c.capacity,
    status: c.status,
    planId: c.planId,
    schoolLevel: c.schoolLevel,
    grade: c.grade,
    previousClassId: c.previousClassId,
  };
}

function toClassDto(c: ClassWithCourse, activeEnrollmentCount: number): ClassDto {
  return { ...toClassInfo(c), course: c.course, activeEnrollmentCount };
}

/** 稽核日誌用：日期存成台北日期字串，不含關聯資料。 */
function auditView(c: Class) {
  return toClassInfo(c);
}
