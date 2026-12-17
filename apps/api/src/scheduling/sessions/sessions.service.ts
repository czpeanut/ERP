import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma, Session } from '@erp/db';
import { ErrorCode } from '@erp/shared';
import type { SessionSlot } from '../../common/events/domain-events';
import { DomainEventBus } from '../../common/events/domain-event-bus';
import { AuditService } from '../../core/audit.service';
import { ClassesService } from '../../core/classes.service';
import { PrismaService } from '../../prisma/prisma.service';
import { ClassSchedulesService } from '../class-schedules/class-schedules.service';
import { type ConflictViewer, ConflictCheckService } from '../conflicts/conflict-check.service';
import type { ConflictDto } from '../conflicts/conflicts.dto';
import { HolidaysService } from '../holidays/holidays.service';
import { addDays } from '../shared/dates';
import { conflict, invalid, notFound, unprocessable } from '../shared/errors';
import { DEFAULT_MAX_EXPAND_DAYS, expandSchedules } from './expand-schedules';
import type {
  CancelSessionDto,
  GenerateSessionsResultDto,
  PlannedSessionDto,
  SessionDto,
  UpdateSessionDto,
} from './sessions.dto';

export function toSessionDto(s: Session): SessionDto {
  return {
    id: s.id,
    classId: s.classId,
    branchId: s.branchId,
    seq: s.seq,
    teacherId: s.teacherId,
    classroomId: s.classroomId,
    startsAt: s.startsAt.toISOString(),
    endsAt: s.endsAt.toISOString(),
    status: s.status,
    isMakeup: s.isMakeup,
    cancelReason: s.cancelReason,
  };
}

const toSlot = (s: Session): SessionSlot => ({
  startsAt: s.startsAt.toISOString(),
  endsAt: s.endsAt.toISOString(),
  teacherId: s.teacherId,
  classroomId: s.classroomId,
});

/** 寫入前的衝突檢查沒通過：列出全部衝突，不寫入。 */
function sessionConflict(conflicts: ConflictDto[]): ConflictException {
  return new ConflictException({
    code: ErrorCode.SESSION_CONFLICT,
    message: `排課有 ${conflicts.length} 個衝突，沒有寫入`,
    details: { conflicts },
  });
}

export interface Actor {
  userId: string;
  viewer: ConflictViewer;
}

/** 課堂：依班級規則展開、單堂改期／換老師／換教室、取消。 */
@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly classes: ClassesService,
    private readonly schedules: ClassSchedulesService,
    private readonly holidays: HolidaysService,
    private readonly conflicts: ConflictCheckService,
    private readonly events: DomainEventBus,
    private readonly audit: AuditService,
  ) {}

  /**
   * 依班級的週期規則，從開班日起展開 `totalSessions` 堂課；遇停課日跳過並順延。
   * 先做衝突檢查，有衝突時列出全部、不寫入（dryRun 只預覽）。
   * 班級已有課堂時不能重新展開，單堂異動請用課堂 API。
   */
  async generate(
    branchId: string,
    classId: string,
    dryRun: boolean,
    actor: Actor,
  ): Promise<GenerateSessionsResultDto> {
    return this.prisma.$transaction(async (tx) => {
      const klass = await this.classes.findInBranch(branchId, classId, tx);
      if (klass.status === 'CLOSED') throw conflict('班級已結業，不能展開課堂');
      if (klass.planId) {
        const plan = await tx.schedulePlan.findUniqueOrThrow({
          where: { id: klass.planId },
          select: { status: true },
        });
        if (plan.status !== 'FINALIZED') throw conflict('課表版本定稿後才能展開課堂');
      }
      const existing = await tx.session.count({ where: { classId } });
      if (existing > 0) {
        throw conflict('這個班級已經有課堂，不能重新展開', { sessionCount: existing });
      }
      const rules = await this.schedules.rules(classId, tx);
      if (rules.length === 0) throw unprocessable('班級還沒有排課規則');

      const holidays = await this.holidays.dates(
        branchId,
        klass.termStart,
        addDays(klass.termStart, DEFAULT_MAX_EXPAND_DAYS),
        tx,
      );
      const planned = expandSchedules({
        from: klass.termStart,
        firstSeq: 1,
        count: klass.totalSessions,
        schedules: rules,
        holidays,
      });
      if (planned.length < klass.totalSessions) {
        throw unprocessable(
          `排課規則只能排出 ${planned.length} 堂，不足總堂數 ${klass.totalSessions} 堂，請檢查規則的生效期間`,
          { planned: planned.length, totalSessions: klass.totalSessions },
        );
      }

      const found = await this.conflicts.check(
        branchId,
        planned.map((p) => ({ ...p, classId })),
        { tx },
      );
      const conflicts = this.conflicts.toDtos(found, actor.viewer);
      const preview = (ids?: string[]): PlannedSessionDto[] =>
        planned.map((p, i) => ({
          id: ids?.[i] ?? null,
          seq: p.seq,
          date: p.date,
          startsAt: p.startsAt.toISOString(),
          endsAt: p.endsAt.toISOString(),
          teacherId: p.teacherId,
          classroomId: p.classroomId,
        }));
      if (dryRun) return { created: false, sessions: preview(), conflicts };
      if (conflicts.length > 0) throw sessionConflict(conflicts);

      const created = await tx.session.createManyAndReturn({
        data: planned.map((p) => ({
          classId,
          branchId,
          seq: p.seq,
          teacherId: p.teacherId,
          classroomId: p.classroomId,
          startsAt: p.startsAt,
          endsAt: p.endsAt,
        })),
      });
      created.sort((a, b) => a.seq - b.seq);
      for (const s of created) {
        await this.audit.record(
          { action: 'create', entity: 'sessions', entityId: s.id, after: toSessionDto(s) },
          tx,
        );
      }
      return { created: true, sessions: preview(created.map((s) => s.id)), conflicts: [] };
    });
  }

  /** 單堂改期、換老師、換教室。先做衝突檢查（排除原課堂），通過後發出 `session.rescheduled`。 */
  async update(
    branchId: string,
    id: string,
    dto: UpdateSessionDto,
    actor: Actor,
  ): Promise<SessionDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.findScheduled(tx, branchId, id);
      const next = {
        startsAt: dto.startsAt ? new Date(dto.startsAt) : before.startsAt,
        endsAt: dto.endsAt ? new Date(dto.endsAt) : before.endsAt,
        teacherId: dto.teacherId ?? before.teacherId,
        classroomId: dto.classroomId === undefined ? before.classroomId : dto.classroomId,
      };
      if (!(next.startsAt.getTime() < next.endsAt.getTime())) {
        throw invalid('開始時間必須早於結束時間');
      }
      const unchanged =
        next.startsAt.getTime() === before.startsAt.getTime() &&
        next.endsAt.getTime() === before.endsAt.getTime() &&
        next.teacherId === before.teacherId &&
        next.classroomId === before.classroomId;
      if (unchanged) return toSessionDto(before);

      const found = await this.conflicts.check(
        branchId,
        [{ ...next, classId: before.classId, seq: before.seq }],
        {
          tx,
          excludeSessionIds: [id],
        },
      );
      if (found.length > 0) throw sessionConflict(this.conflicts.toDtos(found, actor.viewer));

      const after = await tx.session.update({ where: { id }, data: next });
      await this.audit.record(
        {
          action: 'update',
          entity: 'sessions',
          entityId: id,
          before: toSessionDto(before),
          after: toSessionDto(after),
        },
        tx,
      );
      await this.events.publish(tx, 'session.rescheduled', {
        sessionId: id,
        classId: after.classId,
        branchId,
        previous: toSlot(before),
        current: toSlot(after),
        actorUserId: actor.userId,
      });
      return toSessionDto(after);
    });
  }

  /** 取消課堂並發出 `session.cancelled`（Phase 2 用來產生補課需求）。 */
  async cancel(
    branchId: string,
    id: string,
    dto: CancelSessionDto,
    actor: Actor,
  ): Promise<SessionDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.findScheduled(tx, branchId, id);
      const after = await tx.session.update({
        where: { id },
        data: { status: 'CANCELLED', cancelReason: dto.reason },
      });
      await this.audit.record(
        {
          action: 'cancel',
          entity: 'sessions',
          entityId: id,
          before: toSessionDto(before),
          after: toSessionDto(after),
        },
        tx,
      );
      await this.events.publish(tx, 'session.cancelled', {
        sessionId: id,
        classId: after.classId,
        branchId,
        seq: after.seq,
        reason: dto.reason,
        actorUserId: actor.userId,
      });
      return toSessionDto(after);
    });
  }

  /** 分校內、尚未上課也未取消的課堂；其他分校的課堂當作找不到。 */
  private async findScheduled(
    tx: Prisma.TransactionClient,
    branchId: string,
    id: string,
  ): Promise<Session> {
    const s = await tx.session.findFirst({ where: { id, branchId } });
    if (!s) throw notFound('找不到這堂課');
    if (s.status === 'CANCELLED') throw conflict('這堂課已經取消');
    if (s.status === 'COMPLETED') throw conflict('這堂課已經上完，不能異動');
    return s;
  }
}
