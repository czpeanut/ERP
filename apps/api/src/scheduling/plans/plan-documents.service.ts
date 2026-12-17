import { ForbiddenException, Injectable } from '@nestjs/common';
import type { Prisma } from '@erp/db';
import { ErrorCode, toTaipeiDateString } from '@erp/shared';
import type { AuthUser } from '../../common/auth/auth-user';
import { PrismaService } from '../../prisma/prisma.service';
import { formatDateOnly } from '../shared/dates';
import { conflict, notFound } from '../shared/errors';
import {
  type BranchContact,
  type PlanPdfEntry,
  renderInvitation,
  renderTimetable,
} from './plan-pdf';
import { PlansService } from './plans.service';

const GRADE = ['一', '二', '三'];

const entryInclude = {
  class: {
    select: {
      name: true,
      grade: true,
      schoolLevel: true,
      termStart: true,
      termEnd: true,
    },
  },
  teacher: {
    select: {
      id: true,
      name: true,
      stageName: true,
      subject: true,
      phone: true,
      user: { select: { email: true } },
    },
  },
  classroom: { select: { name: true } },
} as const;
type EntryRow = Prisma.ClassScheduleGetPayload<{ include: typeof entryInclude }>;

export interface PdfFile {
  filename: string;
  content: Buffer;
}

/** 定稿課表的文件：分校課表 PDF（含講師聯絡方式）與講師邀課函（含班主任聯絡方式）。 */
@Injectable()
export class PlanDocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: PlansService,
  ) {}

  async timetable(branchId: string, planId: string): Promise<PdfFile> {
    const plan = await this.finalizedPlan(planId, branchId);
    const rows = await this.rows(planId);
    const teachers = new Map(rows.map((r) => [r.teacher.id, r.teacher]));
    const content = await renderTimetable({
      branch: await this.branchContact(plan.branchId),
      term: plan.term,
      planName: plan.name,
      finalizedDate: toTaipeiDateString(plan.finalizedAt!),
      entries: rows.map(toEntry),
      teachers: [...teachers.values()]
        .map((t) => ({
          name: t.stageName ?? t.name,
          subject: t.subject,
          phone: t.phone,
          email: t.user?.email ?? null,
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant')),
    });
    return { filename: `timetable-${plan.term}.pdf`, content };
  }

  /** 講師邀課函；branchId 為 null 表示講師本人下載（只能下載自己的）。 */
  async invitation(branchId: string | null, planId: string, teacherId: string): Promise<PdfFile> {
    const plan = await this.finalizedPlan(planId, branchId ?? undefined);
    const rows = await this.rows(planId, teacherId);
    if (rows.length === 0) throw notFound('這位講師在課表版本中沒有課');
    const teacher = rows[0]!.teacher;
    const content = await renderInvitation({
      branch: await this.branchContact(plan.branchId),
      term: plan.term,
      planName: plan.name,
      issuedDate: toTaipeiDateString(new Date()),
      teacherName: teacher.stageName ?? teacher.name,
      entries: rows.map(toEntry),
    });
    return { filename: `invitation-${plan.term}-${teacherId}.pdf`, content };
  }

  async ownInvitation(user: AuthUser, planId: string): Promise<PdfFile> {
    const teacher = await this.prisma.teacher.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!teacher) {
      throw new ForbiddenException({ code: ErrorCode.FORBIDDEN, message: '帳號沒有關聯講師資料' });
    }
    return this.invitation(null, planId, teacher.id);
  }

  private async finalizedPlan(planId: string, branchId?: string) {
    const plan = await this.plans.find(this.prisma, planId, branchId);
    if (plan.status !== 'FINALIZED') throw conflict('課表版本定稿後才能產生課表與邀課函');
    return plan;
  }

  /** 版本中的課，依星期（週一在前、週日最後）、時間排序。 */
  private async rows(planId: string, teacherId?: string): Promise<EntryRow[]> {
    const rows = await this.prisma.classSchedule.findMany({
      where: { class: { planId }, ...(teacherId ? { teacherId } : {}) },
      include: entryInclude,
      orderBy: [{ startMinute: 'asc' }, { class: { name: 'asc' } }],
    });
    const day = (w: number) => (w === 0 ? 7 : w);
    return rows.sort((a, b) => day(a.weekday) - day(b.weekday));
  }

  private async branchContact(branchId: string): Promise<BranchContact> {
    const branch = await this.prisma.branch.findUniqueOrThrow({
      where: { id: branchId },
      select: { name: true, phone: true, email: true, lineId: true, address: true },
    });
    const managers = await this.prisma.userBranchRole.findMany({
      where: { branchId, role: 'BRANCH_MANAGER', user: { active: true } },
      select: { user: { select: { name: true } } },
      orderBy: { user: { name: 'asc' } },
    });
    return { ...branch, managers: managers.map((m) => m.user.name) };
  }
}

function toEntry(r: EntryRow): PlanPdfEntry {
  const level =
    r.class.schoolLevel === 'SENIOR' ? '高' : r.class.schoolLevel === 'JUNIOR' ? '國' : '';
  return {
    weekday: r.weekday,
    startMinute: r.startMinute,
    endMinute: r.endMinute,
    className: r.class.name,
    grade: r.class.grade ? `${level}${GRADE[r.class.grade - 1]}` : '',
    teacherName: r.teacher.stageName ?? r.teacher.name,
    classroomName: r.classroom?.name ?? '',
    // 每條規則的實際生效期間（學期中途換老師時，新舊規則各列一行）
    termStart: formatDateOnly(
      r.effectiveFrom > r.class.termStart ? r.effectiveFrom : r.class.termStart,
    ),
    termEnd: formatDateOnly(
      r.effectiveTo && r.effectiveTo < r.class.termEnd ? r.effectiveTo : r.class.termEnd,
    ),
  };
}
