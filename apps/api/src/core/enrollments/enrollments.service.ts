import {
  ConflictException,
  HttpException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Prisma } from '@erp/db';
import { EnrollmentStatus, ErrorCode, toTaipeiDateString } from '@erp/shared';
import { DomainEventBus } from '../../common/events/domain-event-bus';
import { type Page, pageArgs, toPage } from '../../common/http/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { SessionQueriesService } from '../../scheduling/session-query.service';
import { AuditService } from '../audit/audit.service';
import { ClassesService, type ClassInfo } from '../classes/classes.service';
import { notFound } from '../shared/not-found';
import type {
  CarryOverResultDto,
  CarryOverStudentDto,
  CreateEnrollmentDto,
  EnrollmentDto,
  EnrollmentListQueryDto,
  WithdrawEnrollmentDto,
} from './enrollments.dto';

/**
 * 「仍在班上」的狀態：同一班不可重複報名、可以退班。
 * 名額只計 ACTIVE（休學 SUSPENDED 不佔名額，復學時需有空位），與 ClassesService 的在讀人數一致。
 */
const CURRENT: EnrollmentStatus[] = [EnrollmentStatus.ACTIVE, EnrollmentStatus.SUSPENDED];

const withNames = {
  student: { select: { code: true, name: true } },
  class: { select: { code: true, name: true } },
} as const;
type EnrollmentWithNames = Prisma.EnrollmentGetPayload<{ include: typeof withNames }>;

/**
 * 報名、插班、退班。報名屬於分校，所有查詢都以 branchId 過濾。
 *
 * 交易語意：報名與 `enrollment.created` 事件在同一個交易內處理；訂閱者（A1 產生帳單）
 * 失敗時整筆報名回復，不會有「報名成功但沒有帳單」的狀態。退班與 `enrollment.withdrawn` 亦同。
 */
@Injectable()
export class EnrollmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly classes: ClassesService,
    private readonly events: DomainEventBus,
    private readonly audit: AuditService,
    private readonly sessionQueries: SessionQueriesService,
  ) {}

  // ───────────── 給其他模組使用（「在讀」只算 ACTIVE，休學 SUSPENDED 不算） ─────────────

  /** 班級目前在讀（ACTIVE）的報名：學生與從第幾堂開始上。可傳入目前的交易。 */
  async activeEnrollmentsOfClass(
    branchId: string,
    classId: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<{ studentId: string; startSessionSeq: number }[]> {
    return db.enrollment.findMany({
      where: { branchId, classId, status: EnrollmentStatus.ACTIVE },
      select: { studentId: true, startSessionSeq: true },
      orderBy: { studentId: 'asc' },
    });
  }

  /**
   * 這些學生在**所有分校**的在讀（ACTIVE）報名，給排課的學生衝堂檢查用。
   * 只回傳 ID 與堂次，不含其他分校的學生或班級資料。
   */
  async activeEnrollmentsOfStudents(
    studentIds: string[],
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<{ studentId: string; classId: string; branchId: string; startSessionSeq: number }[]> {
    const unique = [...new Set(studentIds)];
    if (unique.length === 0) return [];
    return db.enrollment.findMany({
      where: { studentId: { in: unique }, status: EnrollmentStatus.ACTIVE },
      select: { studentId: true, classId: true, branchId: true, startSessionSeq: true },
      orderBy: [{ studentId: 'asc' }, { classId: 'asc' }],
    });
  }

  // ───────────── API ─────────────

  /** 班級名單。 */
  async listByClass(
    branchId: string,
    classId: string,
    query: EnrollmentListQueryDto,
  ): Promise<Page<EnrollmentDto>> {
    await this.classes.findInBranch(branchId, classId);
    return this.search({ branchId, classId, ...statusFilter(query) }, query, [
      { student: { code: 'asc' } },
    ]);
  }

  /** 學生在目前分校的報名紀錄（其他分校的不會出現）。 */
  async listByStudent(
    branchId: string,
    studentId: string,
    query: EnrollmentListQueryDto,
  ): Promise<Page<EnrollmentDto>> {
    if (
      !(await this.prisma.student.findUnique({ where: { id: studentId }, select: { id: true } }))
    ) {
      throw notFound('找不到這位學生');
    }
    return this.search({ branchId, studentId, ...statusFilter(query) }, query, [
      { enrolledAt: 'desc' },
    ]);
  }

  async get(branchId: string, id: string): Promise<EnrollmentDto> {
    return toEnrollmentDto(await this.find(this.prisma, branchId, id));
  }

  /**
   * 報名（含插班）。檢查：班級為 OPEN、未額滿、學生沒有重複報名同一班。
   * 以 `SELECT … FOR UPDATE` 鎖住班級，同一班的報名依序處理，名額不會超賣。
   */
  enroll(
    branchId: string,
    classId: string,
    dto: CreateEnrollmentDto,
    actorUserId: string | null,
  ): Promise<EnrollmentDto> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM classes WHERE id = ${classId} AND "branchId" = ${branchId} FOR UPDATE`;
      const klass = await this.classes.assertEnrollable(branchId, classId, tx);

      const student = await tx.student.findUnique({
        where: { id: dto.studentId },
        select: { id: true, active: true },
      });
      if (!student) throw notFound('找不到這位學生');
      if (!student.active) {
        throw new UnprocessableEntityException({
          code: ErrorCode.CONSTRAINT_VIOLATION,
          message: '學生資料已停用，請先重新啟用',
        });
      }

      const existing = await tx.enrollment.findFirst({
        where: { classId, studentId: student.id, status: { in: CURRENT } },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: '學生已報名這個班級',
          details: { enrollmentId: existing.id },
        });
      }

      const active = await tx.enrollment.count({
        where: { classId, status: EnrollmentStatus.ACTIVE },
      });
      if (active >= klass.capacity) {
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: `班級已額滿（上限 ${klass.capacity} 人）`,
          details: { capacity: klass.capacity, activeEnrollmentCount: active },
        });
      }

      const startSessionSeq =
        dto.startSessionSeq !== undefined
          ? checkStartSeq(klass, dto.startSessionSeq)
          : defaultStartSeq(
              klass,
              await this.sessionQueries.nextUnheldSessionSeq(branchId, classId, new Date(), tx),
            );
      const created = await tx.enrollment.create({
        data: { studentId: student.id, classId, branchId, startSessionSeq },
        include: withNames,
      });
      await this.audit.record(
        { action: 'create', entity: 'enrollments', entityId: created.id, after: created },
        tx,
      );
      await this.events.publish(tx, 'enrollment.created', {
        enrollmentId: created.id,
        studentId: created.studentId,
        classId,
        branchId,
        startSessionSeq,
        actorUserId,
      });
      return toEnrollmentDto(created);
    });
  }

  /**
   * 學年升級後結轉學生：把上一學年班級（previousClassId）在讀或已結業的學生報名到這個班級，
   * 從第 1 堂開始，照一般報名流程產生帳單。已報名、停用、額滿或其他原因無法報名的學生列在 skipped。
   */
  async carryOver(
    branchId: string,
    classId: string,
    actorUserId: string | null,
  ): Promise<CarryOverResultDto> {
    const klass = await this.classes.findInBranch(branchId, classId);
    if (!klass.previousClassId) {
      throw new UnprocessableEntityException({
        code: ErrorCode.CONSTRAINT_VIOLATION,
        message: '這個班級不是由學年升級建立，沒有可結轉的學生',
      });
    }
    const previous = await this.prisma.enrollment.findMany({
      where: {
        classId: klass.previousClassId,
        branchId,
        status: { in: [EnrollmentStatus.ACTIVE, EnrollmentStatus.COMPLETED] },
      },
      select: { studentId: true, student: { select: { name: true } } },
      distinct: ['studentId'],
      orderBy: { studentId: 'asc' },
    });
    const enrolled: CarryOverStudentDto[] = [];
    const skipped: CarryOverStudentDto[] = [];
    for (const p of previous) {
      const row = { studentId: p.studentId, studentName: p.student.name };
      try {
        await this.enroll(
          branchId,
          classId,
          { studentId: p.studentId, startSessionSeq: 1 },
          actorUserId,
        );
        enrolled.push(row);
      } catch (e) {
        if (!(e instanceof HttpException)) throw e;
        const body = e.getResponse() as { message?: string };
        skipped.push({ ...row, reason: body.message ?? '無法報名' });
      }
    }
    return { enrolled, skipped };
  }

  /** 退班：ACTIVE／SUSPENDED → WITHDRAWN，並發出 `enrollment.withdrawn`（Phase 2 由 A1 計算退費）。 */
  withdraw(
    branchId: string,
    id: string,
    dto: WithdrawEnrollmentDto,
    actorUserId: string | null,
  ): Promise<EnrollmentDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.find(tx, branchId, id);
      if (!CURRENT.includes(before.status as EnrollmentStatus)) {
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: '只有在讀或休學中的報名可以退班',
          details: { status: before.status },
        });
      }
      const klass = await this.classes.findInBranch(branchId, before.classId, tx);
      if (klass.status === 'CLOSED') {
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: '班級已結業，不能退班',
        });
      }

      const withdrawnAt = new Date();
      // 以原狀態作為條件更新，避免兩個請求同時退班。
      const { count } = await tx.enrollment.updateMany({
        where: { id, branchId, status: before.status },
        data: { status: EnrollmentStatus.WITHDRAWN, endedAt: withdrawnAt },
      });
      if (count === 0) {
        throw new ConflictException({
          code: ErrorCode.CONFLICT,
          message: '報名狀態已被變更，請重新整理',
        });
      }
      const after = await this.find(tx, branchId, id);
      await this.audit.record(
        {
          action: 'withdraw',
          entity: 'enrollments',
          entityId: id,
          before: { status: before.status, endedAt: before.endedAt },
          after: { status: after.status, endedAt: after.endedAt, reason: dto.reason ?? null },
        },
        tx,
      );
      await this.events.publish(tx, 'enrollment.withdrawn', {
        enrollmentId: id,
        studentId: after.studentId,
        classId: after.classId,
        branchId,
        withdrawnAt: withdrawnAt.toISOString(),
        actorUserId,
      });
      return toEnrollmentDto(after);
    });
  }

  private async search(
    where: Prisma.EnrollmentWhereInput,
    query: EnrollmentListQueryDto,
    orderBy: Prisma.EnrollmentOrderByWithRelationInput[],
  ): Promise<Page<EnrollmentDto>> {
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.enrollment.findMany({
        where,
        include: withNames,
        orderBy: [...orderBy, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.enrollment.count({ where }),
    ]);
    return toPage(rows.map(toEnrollmentDto), total, query);
  }

  private async find(
    db: Prisma.TransactionClient,
    branchId: string,
    id: string,
  ): Promise<EnrollmentWithNames> {
    const e = await db.enrollment.findFirst({ where: { id, branchId }, include: withNames });
    if (!e) throw notFound('找不到這筆報名');
    return e;
  }
}

/** 指定的開始堂次不可超過總堂數（下限 1 由 DTO 驗證）。 */
function checkStartSeq(klass: ClassInfo, requested: number): number {
  if (requested > klass.totalSessions) {
    throw new UnprocessableEntityException({
      code: ErrorCode.CONSTRAINT_VIOLATION,
      message: `開始堂次不能超過總堂數（${klass.totalSessions} 堂）`,
    });
  }
  return requested;
}

/**
 * 未指定開始堂次時的預設值：下一堂尚未上的課（排課模組提供；原定時間未到的取消課堂算尚未上，補課堂不算）。
 * - 有下一堂 → 從那一堂開始。
 * - 沒有課堂、但還沒到開班日（尚未排課）→ 從第 1 堂開始。
 * - 已開課卻沒有下一堂（課都上完，或沒有排課資料）→ 422，請使用者指定。
 */
function defaultStartSeq(klass: ClassInfo, nextUnheld: number | null): number {
  if (nextUnheld !== null) return nextUnheld;
  if (toTaipeiDateString(new Date()) < klass.termStart) return 1;
  throw new UnprocessableEntityException({
    code: ErrorCode.CONSTRAINT_VIOLATION,
    message: '找不到尚未上的課堂，請指定從第幾堂開始上（startSessionSeq）',
  });
}

function statusFilter(q: EnrollmentListQueryDto): Prisma.EnrollmentWhereInput {
  return q.status ? { status: q.status } : {};
}

function toEnrollmentDto(e: EnrollmentWithNames): EnrollmentDto {
  return {
    id: e.id,
    branchId: e.branchId,
    studentId: e.studentId,
    studentCode: e.student.code,
    studentName: e.student.name,
    classId: e.classId,
    classCode: e.class.code,
    className: e.class.name,
    status: e.status as EnrollmentStatus,
    startSessionSeq: e.startSessionSeq,
    enrolledAt: e.enrolledAt.toISOString(),
    endedAt: e.endedAt?.toISOString() ?? null,
  };
}
