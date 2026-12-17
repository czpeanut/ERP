import { Injectable } from '@nestjs/common';
import type { Prisma } from '@erp/db';
import { type AuthUser, isHqAdmin } from '../../common/auth/auth-user';
import { ClassesService } from '../../core/classes.service';
import { ClassroomsService } from '../../core/classrooms.service';
import { PrismaService } from '../../prisma/prisma.service';
import { assertDateRange } from '../availability/availability.service';
import { addDays, taipeiMinuteToUtc } from '../shared/dates';
import { TeachersService } from '../teachers/teachers.service';
import type { TimetableEntryDto, TimetableQueryDto } from './timetable.dto';

/** 課表一次最多查詢的天數（月檢視約 6 週，留一些餘裕）。 */
export const MAX_TIMETABLE_DAYS = 93;

const select = {
  id: true,
  branchId: true,
  classId: true,
  seq: true,
  teacherId: true,
  classroomId: true,
  startsAt: true,
  endsAt: true,
  status: true,
  isMakeup: true,
  cancelReason: true,
  teacher: { select: { id: true, name: true } },
} satisfies Prisma.SessionSelect;

/**
 * 課表查詢（依老師、教室、班級；日／週／月由前端用 from、to 決定）。
 *
 * 可見範圍：
 * - 教室、班級、不指定條件：只看目前分校。
 * - 指定老師：跨所有分校。老師本人與總部看得到全部細節；其他人看其他分校的課堂只顯示「忙碌」。
 */
@Injectable()
export class TimetableService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly teachers: TeachersService,
    private readonly classes: ClassesService,
    private readonly classrooms: ClassroomsService,
  ) {}

  async list(
    user: AuthUser,
    branchId: string,
    query: TimetableQueryDto,
  ): Promise<TimetableEntryDto[]> {
    assertDateRange(query.from, query.to, MAX_TIMETABLE_DAYS);

    let fullAccess = isHqAdmin(user);
    if (query.teacherId) {
      const teacher = await this.teachers.require(query.teacherId);
      fullAccess ||= teacher.userId === user.id;
    }
    // 只有「指定老師、未指定教室或班級」時才跨分校；教室與班級都屬於分校。
    const crossBranch = Boolean(query.teacherId) && !query.classroomId && !query.classId;

    const where: Prisma.SessionWhereInput = {
      ...(crossBranch ? {} : { branchId }),
      ...(query.teacherId ? { teacherId: query.teacherId } : {}),
      ...(query.classroomId ? { classroomId: query.classroomId } : {}),
      ...(query.classId ? { classId: query.classId } : {}),
      startsAt: {
        gte: taipeiMinuteToUtc(query.from, 0),
        lt: taipeiMinuteToUtc(addDays(query.to, 1), 0),
      },
      ...(query.includeCancelled ? {} : { status: { not: 'CANCELLED' } }),
    };
    const rows = await this.prisma.session.findMany({
      where,
      select,
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });

    const isBusy = (s: (typeof rows)[number]) => s.branchId !== branchId && !fullAccess;
    // 只查需要顯示細節的課堂的名稱；跨分校（老師本人、總部）時不限分校。
    const visible = rows.filter((s) => !isBusy(s));
    const nameScope = crossBranch && fullAccess ? {} : { branchId };
    const [classNames, roomNames] = await Promise.all([
      this.classes.namesByIds(
        visible.map((s) => s.classId),
        nameScope,
      ),
      this.classrooms.namesByIds(
        visible.flatMap((s) => (s.classroomId ? [s.classroomId] : [])),
        nameScope,
      ),
    ]);

    const out: TimetableEntryDto[] = [];
    for (const s of rows) {
      const busy = isBusy(s);
      // 其他分校取消的課不影響忙碌狀態，也不透露
      if (busy && s.status === 'CANCELLED') continue;
      out.push(
        busy
          ? {
              busy: true,
              id: null,
              branchId: s.branchId,
              classId: null,
              classCode: null,
              className: null,
              seq: null,
              teacher: s.teacher,
              classroomId: null,
              classroomName: null,
              startsAt: s.startsAt.toISOString(),
              endsAt: s.endsAt.toISOString(),
              status: null,
              isMakeup: null,
              cancelReason: null,
            }
          : {
              busy: false,
              id: s.id,
              branchId: s.branchId,
              classId: s.classId,
              classCode: classNames.get(s.classId)?.code ?? null,
              className: classNames.get(s.classId)?.name ?? null,
              seq: s.seq,
              teacher: s.teacher,
              classroomId: s.classroomId,
              classroomName: s.classroomId ? (roomNames.get(s.classroomId) ?? null) : null,
              startsAt: s.startsAt.toISOString(),
              endsAt: s.endsAt.toISOString(),
              status: s.status,
              isMakeup: s.isMakeup,
              cancelReason: s.cancelReason,
            },
      );
    }
    return out;
  }
}
