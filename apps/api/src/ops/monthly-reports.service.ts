import { Injectable } from '@nestjs/common';
import type { Prisma, TeacherMonthlyReport } from '@erp/db';
import { mulDivRoundHalfUp } from '@erp/shared';
import type { AuthUser } from '../common/auth/auth-user';
import { NotificationsService } from '../common/notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type {
  MonthlyFiguresDto,
  MonthlyReportDto,
  MonthlyStatsDto,
  MonthlyStatsQueryDto,
  MonthlyTrendPointDto,
  MyMonthlyReportDto,
  SaveMonthlyReportDto,
  TeamMonthlyDto,
} from './ops.dto';
import {
  addMonths,
  formatDate,
  invalid,
  lastMonth,
  monthDate,
  monthOf,
  notFound,
  todayTaipei,
} from './shared';

const ZERO: MonthlyFiguresDto = { students: 0, trials: 0, retained: 0 };
const add = (a: MonthlyFiguresDto, b: MonthlyFiguresDto): MonthlyFiguresDto => ({
  students: a.students + b.students,
  trials: a.trials + b.trials,
  retained: a.retained + b.retained,
});
const figures = (r: MonthlyFiguresDto): MonthlyFiguresDto => ({
  students: r.students,
  trials: r.trials,
  retained: r.retained,
});

/** 團隊月報：講師每月繳交在籍、試聽、留班人數，彙整成團隊與講師的數據。 */
@Injectable()
export class MonthlyReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  // ───────────── 講師 ─────────────

  async mine(user: AuthUser, month = lastMonth()): Promise<MyMonthlyReportDto[]> {
    const teacher = await this.myTeacher(user);
    const memberships = await this.prisma.teamMember.findMany({
      where: { teacherId: teacher.id, team: { active: true } },
      select: { team: { select: { id: true, name: true } } },
      orderBy: { isPrimary: 'desc' },
    });
    const reports = await this.prisma.teacherMonthlyReport.findMany({
      where: { teacherId: teacher.id, month: monthDate(month) },
    });
    return memberships.map(({ team }) => {
      const r = reports.find((x) => x.teamId === team.id);
      return { teamId: team.id, teamName: team.name, month, report: r ? toReportDto(r) : null };
    });
  }

  async save(user: AuthUser, dto: SaveMonthlyReportDto): Promise<MyMonthlyReportDto[]> {
    const teacher = await this.myTeacher(user);
    if (dto.month > monthOf(todayTaipei())) throw invalid('不能繳交未來月份的月報');
    if (dto.retained > dto.students) throw invalid('留班人數不可多於在籍人數');
    const member = await this.prisma.teamMember.findFirst({
      where: { teacherId: teacher.id, teamId: dto.teamId, team: { active: true } },
    });
    if (!member) throw notFound('你不是這個團隊的講師');
    const data = {
      students: dto.students,
      trials: dto.trials,
      retained: dto.retained,
      note: dto.note ?? null,
    };
    await this.prisma.teacherMonthlyReport.upsert({
      where: {
        teacherId_teamId_month: {
          teacherId: teacher.id,
          teamId: dto.teamId,
          month: monthDate(dto.month),
        },
      },
      update: data,
      create: { ...data, teacherId: teacher.id, teamId: dto.teamId, month: monthDate(dto.month) },
    });
    return this.mine(user, dto.month);
  }

  // ───────────── 團隊負責人 ─────────────

  async forTeam(teamId: string, month = lastMonth()): Promise<TeamMonthlyDto> {
    const lastYear = addMonths(month, -12);
    const [members, reports] = await Promise.all([
      this.prisma.teamMember.findMany({
        where: { teamId, teacher: { active: true } },
        select: { teacher: { select: { id: true, name: true } } },
        orderBy: { teacher: { name: 'asc' } },
      }),
      this.prisma.teacherMonthlyReport.findMany({
        where: { teamId, month: { in: [monthDate(month), monthDate(lastYear)] } },
      }),
    ]);
    const cur = reports.filter((r) => formatDate(r.month).startsWith(month));
    const ly = reports.filter((r) => formatDate(r.month).startsWith(lastYear));
    const rows = members.map(({ teacher }) => {
      const r = cur.find((x) => x.teacherId === teacher.id);
      const l = ly.find((x) => x.teacherId === teacher.id);
      return {
        teacherId: teacher.id,
        teacherName: teacher.name,
        report: r ? toReportDto(r) : null,
        lastYear: l ? figures(l) : null,
      };
    });
    return {
      month,
      rows,
      totals: cur.reduce<MonthlyFiguresDto>((s, r) => add(s, r), ZERO),
      lastYearTotals: ly.length ? ly.reduce<MonthlyFiguresDto>((s, r) => add(s, r), ZERO) : null,
    };
  }

  async trend(teamId: string, to = lastMonth()): Promise<MonthlyTrendPointDto[]> {
    const months = Array.from({ length: 12 }, (_, i) => addMonths(to, i - 11));
    const reports = await this.prisma.teacherMonthlyReport.findMany({
      where: { teamId, month: { gte: monthDate(months[0]!), lte: monthDate(to) } },
    });
    return months.map((month) => {
      const rs = reports.filter((r) => formatDate(r.month).startsWith(month));
      return {
        month,
        ...rs.reduce<MonthlyFiguresDto>((s, r) => add(s, r), ZERO),
        reporters: rs.length,
      };
    });
  }

  // ───────────── 總部：數據統整 ─────────────

  async stats(q: MonthlyStatsQueryDto): Promise<MonthlyStatsDto> {
    const month = q.month ?? lastMonth();
    const lastYear = addMonths(month, -12);
    const teamWhere: Prisma.TeamWhereInput = {
      active: true,
      regionId: q.regionId,
      schoolLevel: q.schoolLevel,
    };
    const [teams, reports] = await Promise.all([
      this.prisma.team.findMany({
        where: teamWhere,
        include: {
          region: { select: { name: true, sortOrder: true } },
          _count: { select: { members: { where: { teacher: { active: true } } } } },
        },
      }),
      this.prisma.teacherMonthlyReport.findMany({
        where: { team: teamWhere, month: { in: [monthDate(month), monthDate(lastYear)] } },
        include: { teacher: { select: { name: true } }, team: { select: { name: true } } },
      }),
    ]);
    const isCur = (r: { month: Date }) => formatDate(r.month).startsWith(month);
    const teamRows = teams
      .sort(
        (a, b) =>
          a.region.sortOrder - b.region.sortOrder ||
          a.schoolLevel.localeCompare(b.schoolLevel) ||
          a.subject.localeCompare(b.subject),
      )
      .map((t) => {
        const cur = reports.filter((r) => r.teamId === t.id && isCur(r));
        const ly = reports.filter((r) => r.teamId === t.id && !isCur(r));
        const totals = cur.reduce<MonthlyFiguresDto>((s, r) => add(s, r), ZERO);
        const lastYearTotals = ly.length
          ? ly.reduce<MonthlyFiguresDto>((s, r) => add(s, r), ZERO)
          : null;
        return {
          teamId: t.id,
          teamName: t.name,
          regionName: t.region.name,
          schoolLevel: t.schoolLevel,
          subject: t.subject,
          teachers: t._count.members,
          reporters: cur.length,
          ...totals,
          lastYear: lastYearTotals,
          behind: lastYearTotals !== null && totals.students < lastYearTotals.students,
        };
      });

    // 講師排名：同一位講師在多個團隊的月報加總
    const byTeacher = new Map<
      string,
      MonthlyFiguresDto & { name: string; teams: Set<string>; lastYearStudents: number | null }
    >();
    for (const r of reports) {
      let row = byTeacher.get(r.teacherId);
      if (!row) {
        row = { ...ZERO, name: r.teacher.name, teams: new Set(), lastYearStudents: null };
        byTeacher.set(r.teacherId, row);
      }
      if (isCur(r)) {
        Object.assign(row, add(row, r));
        row.teams.add(r.team.name);
      } else {
        row.lastYearStudents = (row.lastYearStudents ?? 0) + r.students;
      }
    }
    const ranked = [...byTeacher.entries()]
      .filter(([, r]) => r.teams.size > 0)
      .sort(([, a], [, b]) => b.students - a.students || a.name.localeCompare(b.name));
    let rank = 0;
    let prevStudents = -1;
    const teachers = ranked.map(([teacherId, r], i) => {
      if (r.students !== prevStudents) rank = i + 1;
      prevStudents = r.students;
      return {
        rank,
        teacherId,
        teacherName: r.name,
        teamName: [...r.teams].join('、'),
        students: r.students,
        trials: r.trials,
        retained: r.retained,
        retentionBasisPoints:
          r.students > 0 ? mulDivRoundHalfUp(r.retained, 10000, r.students) : null,
        lastYearStudents: r.lastYearStudents,
        behind: r.lastYearStudents !== null && r.students < r.lastYearStudents,
      };
    });
    return { month, teams: teamRows, teachers };
  }

  // ───────────── 排程 ─────────────

  /** 每月 1～7 日提醒還沒繳交上個月月報的講師（每人每月一次）。 */
  async remindMissing(now: Date): Promise<number> {
    const today = todayTaipei(now);
    if (Number(today.slice(8, 10)) > 7) return 0;
    const month = addMonths(monthOf(today), -1);
    const members = await this.prisma.teamMember.findMany({
      where: { team: { active: true }, teacher: { active: true, userId: { not: null } } },
      select: {
        teamId: true,
        teacherId: true,
        team: { select: { name: true } },
        teacher: { select: { userId: true } },
      },
    });
    const reported = await this.prisma.teacherMonthlyReport.findMany({
      where: { month: monthDate(month) },
      select: { teacherId: true, teamId: true },
    });
    const done = new Set(reported.map((r) => `${r.teacherId}:${r.teamId}`));
    let sent = 0;
    for (const m of members) {
      if (done.has(`${m.teacherId}:${m.teamId}`)) continue;
      sent += await this.prisma.$transaction((tx) =>
        this.notifications.notify(tx, {
          userIds: [m.teacher.userId!],
          kind: 'monthly_report.missing',
          title: `請繳交 ${month} 月報`,
          body: `${m.team.name}：請繳交 ${month} 的在籍、試聽、留班人數。`,
          link: '/my-monthly-reports',
          email: true,
          dedupeKey: `monthly:${month}:${m.teamId}:${m.teacherId}`,
        }),
      );
    }
    return sent;
  }

  private async myTeacher(user: AuthUser) {
    const teacher = await this.prisma.teacher.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!teacher) throw notFound('你的帳號沒有對應的講師資料');
    return teacher;
  }
}

function toReportDto(r: TeacherMonthlyReport): MonthlyReportDto {
  return {
    id: r.id,
    month: formatDate(r.month).slice(0, 7),
    students: r.students,
    trials: r.trials,
    retained: r.retained,
    note: r.note,
    updatedAt: r.updatedAt.toISOString(),
  };
}
