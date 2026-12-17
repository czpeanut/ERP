import { Injectable } from '@nestjs/common';
import type { ClassSchedule, Prisma } from '@erp/db';
import { AuditService } from '../../core/audit.service';
import { ClassesService } from '../../core/classes.service';
import { ClassroomsService } from '../../core/classrooms.service';
import { PrismaService } from '../../prisma/prisma.service';
import { dateOnly, formatDateOnly } from '../shared/dates';
import { conflict, invalid, notFound, unprocessable } from '../shared/errors';
import type { ScheduleRule } from '../sessions/expand-schedules';
import type {
  ClassScheduleDto,
  CreateClassScheduleDto,
  UpdateClassScheduleDto,
} from './class-schedules.dto';

function toDto(s: ClassSchedule): ClassScheduleDto {
  return {
    id: s.id,
    classId: s.classId,
    weekday: s.weekday,
    startMinute: s.startMinute,
    endMinute: s.endMinute,
    teacherId: s.teacherId,
    classroomId: s.classroomId,
    effectiveFrom: formatDateOnly(s.effectiveFrom),
    effectiveTo: s.effectiveTo ? formatDateOnly(s.effectiveTo) : null,
  };
}

type ScheduleFields = Omit<ClassScheduleDto, 'id' | 'classId'>;

/**
 * 班級的週期上課規則（例如每週二、四 19:00–21:00）。
 * 規則只用來展開課堂；修改規則不會改動已展開的課堂，單堂異動請用課堂 API。
 */
@Injectable()
export class ClassSchedulesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly classes: ClassesService,
    private readonly classrooms: ClassroomsService,
    private readonly audit: AuditService,
  ) {}

  async list(branchId: string, classId: string): Promise<ClassScheduleDto[]> {
    await this.classes.findInBranch(branchId, classId);
    const list = await this.prisma.classSchedule.findMany({
      where: { classId },
      orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }, { id: 'asc' }],
    });
    return list.map(toDto);
  }

  /** 課堂展開用的規則（呼叫端已確認班級屬於分校）。 */
  async rules(
    classId: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<ScheduleRule[]> {
    const list = await db.classSchedule.findMany({ where: { classId } });
    return list.map(toDto);
  }

  async create(
    branchId: string,
    classId: string,
    dto: CreateClassScheduleDto,
  ): Promise<ClassScheduleDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertClassEditable(tx, branchId, classId);
      const fields: ScheduleFields = {
        weekday: dto.weekday,
        startMinute: dto.startMinute,
        endMinute: dto.endMinute,
        teacherId: dto.teacherId,
        classroomId: dto.classroomId ?? null,
        effectiveFrom: dto.effectiveFrom,
        effectiveTo: dto.effectiveTo ?? null,
      };
      await this.assertFields(tx, branchId, fields);
      const created = toDto(await tx.classSchedule.create({ data: toData(classId, fields) }));
      await this.audit.record(
        { action: 'create', entity: 'class_schedules', entityId: created.id, after: created },
        tx,
      );
      return created;
    });
  }

  async update(
    branchId: string,
    classId: string,
    id: string,
    dto: UpdateClassScheduleDto,
  ): Promise<ClassScheduleDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertClassEditable(tx, branchId, classId);
      const existing = await tx.classSchedule.findFirst({ where: { id, classId } });
      if (!existing) throw notFound('找不到這個排課規則');
      const before = toDto(existing);
      const fields: ScheduleFields = {
        weekday: dto.weekday ?? before.weekday,
        startMinute: dto.startMinute ?? before.startMinute,
        endMinute: dto.endMinute ?? before.endMinute,
        teacherId: dto.teacherId ?? before.teacherId,
        classroomId: dto.classroomId === undefined ? before.classroomId : dto.classroomId,
        effectiveFrom: dto.effectiveFrom ?? before.effectiveFrom,
        effectiveTo: dto.effectiveTo === undefined ? before.effectiveTo : dto.effectiveTo,
      };
      await this.assertFields(tx, branchId, fields);
      const after = toDto(
        await tx.classSchedule.update({ where: { id }, data: toData(classId, fields) }),
      );
      await this.audit.record(
        { action: 'update', entity: 'class_schedules', entityId: id, before, after },
        tx,
      );
      return after;
    });
  }

  async remove(branchId: string, classId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.assertClassEditable(tx, branchId, classId);
      const existing = await tx.classSchedule.findFirst({ where: { id, classId } });
      if (!existing) throw notFound('找不到這個排課規則');
      await tx.classSchedule.delete({ where: { id } });
      await this.audit.record(
        { action: 'delete', entity: 'class_schedules', entityId: id, before: toDto(existing) },
        tx,
      );
    });
  }

  private async assertClassEditable(
    tx: Prisma.TransactionClient,
    branchId: string,
    classId: string,
  ): Promise<void> {
    const klass = await this.classes.findInBranch(branchId, classId, tx);
    if (klass.status === 'CLOSED') throw conflict('班級已結業，不能修改排課規則');
  }

  private async assertFields(
    tx: Prisma.TransactionClient,
    branchId: string,
    f: ScheduleFields,
  ): Promise<void> {
    if (f.startMinute >= f.endMinute) throw invalid('開始時刻必須早於結束時刻');
    if (f.effectiveTo !== null && f.effectiveTo < f.effectiveFrom) {
      throw invalid('生效結束日不可早於生效開始日');
    }
    const teacher = await tx.teacher.findUnique({
      where: { id: f.teacherId },
      select: { active: true },
    });
    if (!teacher) throw unprocessable('找不到這位老師', { teacherId: f.teacherId });
    if (!teacher.active) throw unprocessable('老師已停用，不能排課', { teacherId: f.teacherId });
    if (f.classroomId !== null) {
      const room = await this.classrooms.findInBranch(branchId, f.classroomId, tx);
      if (!room.active) {
        throw unprocessable(`教室「${room.name}」已停用，不能排課`, { classroomId: room.id });
      }
    }
  }
}

function toData(classId: string, f: ScheduleFields): Prisma.ClassScheduleUncheckedCreateInput {
  return {
    classId,
    weekday: f.weekday,
    startMinute: f.startMinute,
    endMinute: f.endMinute,
    teacherId: f.teacherId,
    classroomId: f.classroomId,
    effectiveFrom: dateOnly(f.effectiveFrom),
    effectiveTo: f.effectiveTo === null ? null : dateOnly(f.effectiveTo),
  };
}
