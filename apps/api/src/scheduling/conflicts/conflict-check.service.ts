import { BadRequestException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import type { Prisma } from '@erp/db';
import { ErrorCode } from '@erp/shared';
import { BranchesService } from '../../core/branches.service';
import { ClassesService } from '../../core/classes.service';
import { ClassroomsService } from '../../core/classrooms.service';
import { EnrollmentsService } from '../../core/enrollments.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AvailabilityService } from '../availability/availability.service';
import type { AvailabilitySlot } from '../availability/expand-availability';
import { utcToTaipeiMinute } from '../shared/dates';
import type { ConflictDto, ConflictingSlotDto } from './conflicts.dto';
import {
  type CandidateSlot,
  type Conflict,
  detectConflicts,
  type ExistingSession,
  findStudentClashes,
  type RosterEntry,
  type StudentClash,
} from './detect-conflicts';

const DAY_MS = 24 * 60 * 60 * 1000;

/** 沒有分校設定時的交通緩衝分鐘數（與 BranchSetting 的預設值一致）。 */
export const DEFAULT_TRAVEL_BUFFER_MINUTES = 30;

export interface CheckOptions {
  /** 不列入比對的既有課堂（改期時的原課堂）。 */
  excludeSessionIds?: readonly string[];
  /** 可傳入目前的交易，讓檢查與寫入在同一個交易內。 */
  tx?: Prisma.TransactionClient;
}

/** 檢查結果的檢視者：決定其他分校的課堂要不要顯示細節。 */
export interface ConflictViewer {
  branchId: string;
  isHq: boolean;
}

/**
 * 排課衝突檢查。排課、改課、代課在寫入前都先呼叫 `check`，有衝突就列出全部、不寫入。
 * 老師與教室重疊另由資料庫 exclusion constraint 擋下（最後防線）。
 */
@Injectable()
export class ConflictCheckService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly classes: ClassesService,
    private readonly classrooms: ClassroomsService,
    private readonly branches: BranchesService,
    private readonly enrollments: EnrollmentsService,
    private readonly availability: AvailabilityService,
  ) {}

  /** 檢查分校 `branchId` 的候選課堂，回傳所有衝突（無衝突時為空陣列）。 */
  async check(
    branchId: string,
    candidates: readonly Omit<CandidateSlot, 'branchId'>[],
    options: CheckOptions = {},
  ): Promise<Conflict[]> {
    const db = options.tx ?? this.prisma;
    const slots: CandidateSlot[] = candidates.map((c) => ({ ...c, branchId }));
    if (slots.length === 0) return [];
    slots.forEach((c, i) => {
      if (!(c.startsAt.getTime() < c.endsAt.getTime())) {
        throw new BadRequestException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `第 ${i + 1} 堂的開始時間必須早於結束時間`,
          details: { candidateIndex: i },
        });
      }
    });

    await this.assertReferences(db, branchId, slots);

    const minStart = Math.min(...slots.map((c) => c.startsAt.getTime()));
    const maxEnd = Math.max(...slots.map((c) => c.endsAt.getTime()));
    const teacherIds = [...new Set(slots.map((c) => c.teacherId))];
    const classroomIds = [
      ...new Set(slots.flatMap((c) => (c.classroomId === null ? [] : [c.classroomId]))),
    ];

    // 前後各多抓一天，涵蓋同一天（台北）跨分校的交通緩衝。
    const existing = await db.session.findMany({
      where: {
        status: { not: 'CANCELLED' },
        ...(options.excludeSessionIds?.length
          ? { id: { notIn: [...options.excludeSessionIds] } }
          : {}),
        startsAt: { lt: new Date(maxEnd + DAY_MS) },
        endsAt: { gt: new Date(minStart - DAY_MS) },
        OR: [
          { teacherId: { in: teacherIds } },
          ...(classroomIds.length ? [{ classroomId: { in: classroomIds } }] : []),
        ],
      },
      select: {
        id: true,
        branchId: true,
        classId: true,
        teacherId: true,
        classroomId: true,
        startsAt: true,
        endsAt: true,
      },
      orderBy: { startsAt: 'asc' },
    });

    const fromDate = utcToTaipeiMinute(new Date(minStart)).date;
    const toDate = utcToTaipeiMinute(new Date(maxEnd - 1)).date;
    const availability = new Map<string, AvailabilitySlot[]>();
    for (const teacherId of teacherIds) {
      availability.set(
        teacherId,
        await this.availability.getSlots(teacherId, fromDate, toDate, db),
      );
    }

    const buffers = await this.branches.travelBufferMinutes(
      [branchId, ...existing.map((s) => s.branchId)],
      db,
    );
    const bufferOf = (b: string) => buffers.get(b) ?? DEFAULT_TRAVEL_BUFFER_MINUTES;

    const studentClashes = await this.studentClashes(db, branchId, slots, {
      minStart,
      maxEnd,
      excludeSessionIds: options.excludeSessionIds ?? [],
    });

    return detectConflicts({
      candidates: slots,
      existing: existing satisfies ExistingSession[],
      availability,
      bufferMinutes: (a, b) => Math.max(bufferOf(a), bufferOf(b)),
      studentClashes,
    });
  }

  /** 候選課堂的在讀學生，在其他班級（所有分校）同時段已有的課。 */
  private async studentClashes(
    db: Prisma.TransactionClient,
    branchId: string,
    slots: readonly CandidateSlot[],
    window: { minStart: number; maxEnd: number; excludeSessionIds: readonly string[] },
  ): Promise<StudentClash[]> {
    const classIds = [...new Set(slots.map((c) => c.classId))];
    const rosterByClass = new Map<string, RosterEntry[]>();
    for (const classId of classIds) {
      rosterByClass.set(
        classId,
        await this.enrollments.activeEnrollmentsOfClass(branchId, classId, db),
      );
    }
    const studentIds = [...rosterByClass.values()].flat().map((r) => r.studentId);
    if (studentIds.length === 0) return [];

    const otherEnrollments = (
      await this.enrollments.activeEnrollmentsOfStudents(studentIds, db)
    ).filter((e) => !classIds.includes(e.classId));
    const otherClassIds = [...new Set(otherEnrollments.map((e) => e.classId))];
    if (otherClassIds.length === 0) return [];

    const otherSessions = await db.session.findMany({
      where: {
        classId: { in: otherClassIds },
        status: { not: 'CANCELLED' },
        ...(window.excludeSessionIds.length
          ? { id: { notIn: [...window.excludeSessionIds] } }
          : {}),
        startsAt: { lt: new Date(window.maxEnd) },
        endsAt: { gt: new Date(window.minStart) },
      },
      select: {
        id: true,
        branchId: true,
        classId: true,
        seq: true,
        teacherId: true,
        classroomId: true,
        startsAt: true,
        endsAt: true,
      },
    });
    return findStudentClashes({
      candidates: slots,
      rosterByClass,
      otherEnrollments,
      otherSessions,
    });
  }

  /** 轉成 API 回應：加上中文說明；其他分校的課堂只顯示為忙碌（總部除外）。 */
  toDtos(conflicts: readonly Conflict[], viewer: ConflictViewer): ConflictDto[] {
    return conflicts.map((c) => ({
      type: c.type,
      candidateIndex: c.candidateIndex,
      message: describe(c),
      conflictingWith: c.with ? toSlotDto(c.with, viewer) : null,
      bufferMinutes: c.bufferMinutes ?? null,
      studentIds: c.studentIds ?? null,
    }));
  }

  /** 候選課堂引用的班級要屬於這個分校、老師要存在且在職。 */
  private async assertReferences(
    db: Prisma.TransactionClient,
    branchId: string,
    slots: readonly CandidateSlot[],
  ): Promise<void> {
    for (const classId of new Set(slots.map((c) => c.classId))) {
      await this.classes.findInBranch(branchId, classId, db);
    }
    for (const classroomId of new Set(
      slots.flatMap((c) => (c.classroomId ? [c.classroomId] : [])),
    )) {
      const room = await this.classrooms.findInBranch(branchId, classroomId, db);
      if (!room.active) {
        throw new UnprocessableEntityException({
          code: ErrorCode.CONSTRAINT_VIOLATION,
          message: `教室「${room.name}」已停用，不能排課`,
          details: { classroomId },
        });
      }
    }
    const teacherIds = [...new Set(slots.map((c) => c.teacherId))];
    const teachers = await db.teacher.findMany({
      where: { id: { in: teacherIds } },
      select: { id: true, active: true },
    });
    for (const id of teacherIds) {
      const t = teachers.find((x) => x.id === id);
      if (!t || !t.active) {
        throw new UnprocessableEntityException({
          code: ErrorCode.CONSTRAINT_VIOLATION,
          message: t ? '老師已停用，不能排課' : '找不到這位老師',
          details: { teacherId: id },
        });
      }
    }
  }
}

function describe(c: Conflict): string {
  const sameBatch =
    c.with?.kind === 'CANDIDATE' ? `（與這次排的第 ${c.with.candidateIndex + 1} 堂）` : '';
  switch (c.type) {
    case 'TEACHER_OVERLAP':
      return `老師在這個時段已有其他課程${sameBatch}`;
    case 'CLASSROOM_OVERLAP':
      return `教室在這個時段已有其他課程${sameBatch}`;
    case 'TRAVEL_BUFFER':
      return `老師同一天在其他分校有課，兩堂之間至少要間隔 ${c.bufferMinutes} 分鐘`;
    case 'OUTSIDE_AVAILABILITY':
      return '超出老師的可授課時段';
    case 'STUDENT_OVERLAP':
      return `有 ${c.studentIds?.length ?? 0} 位學生在這個時段已有其他課程`;
  }
}

function toSlotDto(w: NonNullable<Conflict['with']>, viewer: ConflictViewer): ConflictingSlotDto {
  const slot = w.kind === 'SESSION' ? w.session : w.candidate;
  const visible = viewer.isHq || slot.branchId === viewer.branchId;
  return {
    kind: w.kind,
    sessionId: w.kind === 'SESSION' && visible ? w.session.id : null,
    candidateIndex: w.kind === 'CANDIDATE' ? w.candidateIndex : null,
    branchId: slot.branchId,
    classId: visible ? slot.classId : null,
    startsAt: slot.startsAt.toISOString(),
    endsAt: slot.endsAt.toISOString(),
  };
}
