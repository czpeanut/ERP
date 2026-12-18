import { Injectable } from '@nestjs/common';
import type { Prisma } from '@erp/db';
import { isHqAdmin, type AuthUser } from '../common/auth/auth-user';
import { NotificationsService } from '../common/notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type {
  BranchReportDto,
  BranchReportTaskDto,
  CreateReportFormDto,
  RemindResultDto,
  ReportFormDto,
  ReportOverviewDto,
  ReportPeriodInfoDto,
  ReportValueCompareDto,
  SubmitReportDto,
  UpdateReportFormDto,
} from './ops.dto';
import {
  isPeriodStart,
  lastYearPeriod,
  periodContaining,
  periodEnd,
  recentPeriods,
  shiftPeriod,
  type FormPeriodRule,
} from './report-periods';
import {
  branchOfficeUserIds,
  dateOnly,
  forbidden,
  formatDate,
  invalid,
  notFound,
  regionBranchIds,
  todayTaipei,
  unprocessable,
} from './shared';

const formInclude = {
  createdBy: { select: { name: true } },
  items: { where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }] },
  branches: { include: { branch: { select: { id: true, name: true, code: true } } } },
} satisfies Prisma.ReportFormInclude;
type FormRow = Prisma.ReportFormGetPayload<{ include: typeof formInclude }>;

const ruleOf = (f: { period: FormRow['period']; startDate: Date }): FormPeriodRule => ({
  period: f.period,
  startDate: formatDate(f.startDate),
});

/** 數據回報：區主任（或總部）設定回報表，分校每期填寫，自動與上一期、去年同期比較。 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  // ───────────── 設定（區主任、總部） ─────────────

  async list(user: AuthUser): Promise<ReportFormDto[]> {
    const rows = await this.prisma.reportForm.findMany({
      where: isHqAdmin(user) ? {} : { createdById: user.id },
      include: formInclude,
      orderBy: [{ active: 'desc' }, { createdAt: 'desc' }],
    });
    return rows.map((r) => toFormDto(r));
  }

  async create(user: AuthUser, dto: CreateReportFormDto): Promise<ReportFormDto> {
    const branchIds = await this.assertBranches(user, dto.branchIds);
    this.assertUniqueLabels(dto.items.map((i) => i.label));
    const form = await this.prisma.reportForm.create({
      data: {
        name: dto.name.trim(),
        period: dto.period,
        startDate: dateOnly(dto.startDate),
        createdById: user.id,
        items: {
          create: dto.items.map((i, idx) => ({
            label: i.label.trim(),
            unit: i.unit ?? null,
            sortOrder: idx,
          })),
        },
        branches: { create: branchIds.map((branchId) => ({ branchId })) },
      },
      include: formInclude,
    });
    return toFormDto(form);
  }

  async update(user: AuthUser, id: string, dto: UpdateReportFormDto): Promise<ReportFormDto> {
    await this.ownForm(user, id);
    const branchIds = dto.branchIds ? await this.assertBranches(user, dto.branchIds) : null;
    if (dto.items) this.assertUniqueLabels(dto.items.map((i) => i.label));
    await this.prisma.$transaction(async (tx) => {
      await tx.reportForm.update({
        where: { id },
        data: { name: dto.name?.trim(), active: dto.active },
      });
      if (branchIds) {
        await tx.reportFormBranch.deleteMany({
          where: { formId: id, branchId: { notIn: branchIds } },
        });
        await tx.reportFormBranch.createMany({
          data: branchIds.map((branchId) => ({ formId: id, branchId })),
          skipDuplicates: true,
        });
      }
      if (dto.items) {
        const all = await tx.reportFormItem.findMany({ where: { formId: id } });
        const keep = new Set<string>();
        // 先把要改名的項目暫時改成唯一名稱，避免與其他項目的舊名稱衝突
        for (const [idx, i] of dto.items.entries()) {
          if (!i.id) continue;
          if (!all.some((x) => x.id === i.id)) throw invalid('回報項目不屬於這張回報表');
          keep.add(i.id);
          await tx.reportFormItem.update({
            where: { id: i.id },
            data: { label: `__${i.id}__${idx}` },
          });
        }
        for (const x of all) {
          if (!keep.has(x.id)) {
            await tx.reportFormItem.update({
              where: { id: x.id },
              data: { active: false, label: `${x.label}（已停用 ${x.id.slice(-4)}）` },
            });
          }
        }
        for (const [idx, i] of dto.items.entries()) {
          const data = {
            label: i.label.trim(),
            unit: i.unit ?? null,
            sortOrder: idx,
            active: true,
          };
          if (i.id) await tx.reportFormItem.update({ where: { id: i.id }, data });
          else await tx.reportFormItem.create({ data: { ...data, formId: id } });
        }
      }
    });
    return this.getForm(id);
  }

  async overview(user: AuthUser, id: string, periodStart?: string): Promise<ReportOverviewDto> {
    const form = await this.ownForm(user, id);
    const info = this.periodInfo(form, periodStart);
    const branches = form.branches
      .map((b) => b.branch)
      .sort((a, b) => a.code.localeCompare(b.code));
    const values = await this.valuesFor(
      id,
      branches.map((b) => b.id),
      [info.periodStart, info.previousPeriodStart, info.lastYearPeriodStart],
    );
    const rows = branches.map((b) => {
      const cur = values.get(`${b.id}:${info.periodStart}`);
      return {
        branchId: b.id,
        branchName: b.name,
        submittedAt: cur?.submittedAt ?? null,
        values: compare(form, (p) => values.get(`${b.id}:${p}`)?.values, info),
      };
    });
    const sum = (p: string) => {
      const subs = branches.map((b) => values.get(`${b.id}:${p}`)).filter((v) => v !== undefined);
      if (subs.length === 0) return undefined;
      const out = new Map<string, number>();
      for (const s of subs) for (const [k, v] of s.values) out.set(k, (out.get(k) ?? 0) + v);
      return out;
    };
    return {
      ...info,
      form: toFormDto(form),
      rows,
      totals: compare(form, sum, info),
      recentPeriods: recentPeriods(ruleOf(form), this.currentPeriod(form)),
    };
  }

  /** 通知某一期還沒回報的分校。 */
  async remind(user: AuthUser, id: string, periodStart?: string): Promise<RemindResultDto> {
    const form = await this.ownForm(user, id);
    const { periodStart: p } = this.periodInfo(form, periodStart);
    return { branches: await this.notifyMissing(form, p, user.name) };
  }

  // ───────────── 分校 ─────────────

  async tasksForBranch(branchId: string): Promise<BranchReportTaskDto[]> {
    const forms = await this.prisma.reportForm.findMany({
      where: { active: true, branches: { some: { branchId } } },
      include: formInclude,
      orderBy: { createdAt: 'asc' },
    });
    const out: BranchReportTaskDto[] = [];
    for (const f of forms) {
      const current = this.currentPeriod(f);
      const periods = recentPeriods(ruleOf(f), current);
      const subs = await this.prisma.reportSubmission.findMany({
        where: { formId: f.id, branchId, periodStart: { in: periods.map(dateOnly) } },
        select: { periodStart: true },
      });
      const done = new Set(subs.map((s) => formatDate(s.periodStart)));
      out.push({
        form: toFormDto(f),
        submitted: done.has(current),
        missingPeriods: periods.filter((p) => !done.has(p)),
      });
    }
    return out;
  }

  async getForBranch(
    branchId: string,
    formId: string,
    periodStart?: string,
  ): Promise<BranchReportDto> {
    const form = await this.branchForm(branchId, formId);
    const info = this.periodInfo(form, periodStart);
    const values = await this.valuesFor(
      formId,
      [branchId],
      [info.periodStart, info.previousPeriodStart, info.lastYearPeriodStart],
    );
    return {
      ...info,
      form: toFormDto(form),
      submittedAt: values.get(`${branchId}:${info.periodStart}`)?.submittedAt ?? null,
      values: compare(form, (p) => values.get(`${branchId}:${p}`)?.values, info),
      recentPeriods: recentPeriods(ruleOf(form), this.currentPeriod(form)),
    };
  }

  async submit(
    branchId: string,
    user: AuthUser,
    formId: string,
    dto: SubmitReportDto,
  ): Promise<BranchReportDto> {
    const form = await this.branchForm(branchId, formId);
    if (!form.active) throw unprocessable('這張回報表已停用');
    this.periodInfo(form, dto.periodStart);
    const itemIds = new Set(form.items.map((i) => i.id));
    if (dto.values.some((v) => !itemIds.has(v.itemId))) throw invalid('有回報項目不屬於這張回報表');
    if (new Set(dto.values.map((v) => v.itemId)).size !== dto.values.length) {
      throw invalid('回報項目重複');
    }
    await this.prisma.$transaction(async (tx) => {
      const sub = await tx.reportSubmission.upsert({
        where: {
          formId_branchId_periodStart: { formId, branchId, periodStart: dateOnly(dto.periodStart) },
        },
        update: { submittedById: user.id },
        create: {
          formId,
          branchId,
          periodStart: dateOnly(dto.periodStart),
          submittedById: user.id,
        },
      });
      for (const v of dto.values) {
        await tx.reportValue.upsert({
          where: { submissionId_itemId: { submissionId: sub.id, itemId: v.itemId } },
          update: { value: v.value },
          create: { submissionId: sub.id, itemId: v.itemId, value: v.value },
        });
      }
    });
    return this.getForBranch(branchId, formId, dto.periodStart);
  }

  // ───────────── 排程 ─────────────

  /** 上一期結束後仍未回報的分校，通知班主任與行政（每期每校一次）。 */
  async remindOverdue(now: Date): Promise<number> {
    const forms = await this.prisma.reportForm.findMany({
      where: { active: true },
      include: formInclude,
    });
    let sent = 0;
    for (const f of forms) {
      const current = periodContaining(ruleOf(f), todayTaipei(now));
      if (!current) continue;
      const previous = shiftPeriod(ruleOf(f), current, -1);
      if (periodContaining(ruleOf(f), previous) === null) continue;
      sent += await this.notifyMissing(f, previous, null);
    }
    return sent;
  }

  // ───────────── 內部 ─────────────

  private async notifyMissing(
    form: FormRow,
    periodStart: string,
    by: string | null,
  ): Promise<number> {
    const subs = await this.prisma.reportSubmission.findMany({
      where: { formId: form.id, periodStart: dateOnly(periodStart) },
      select: { branchId: true },
    });
    const done = new Set(subs.map((s) => s.branchId));
    const missing = form.branches.map((b) => b.branch).filter((b) => !done.has(b.id));
    if (missing.length === 0) return 0;
    const end = periodEnd(ruleOf(form), periodStart);
    return this.prisma.$transaction(async (tx) => {
      const office = await branchOfficeUserIds(
        tx,
        missing.map((b) => b.id),
      );
      let count = 0;
      for (const b of missing) {
        const n = await this.notifications.notify(tx, {
          userIds: office.get(b.id) ?? [],
          kind: 'report.missing',
          title: `請回報：${form.name}`,
          body: `${b.name} 尚未回報 ${periodStart}～${end} 的數據。${by ? `（${by} 提醒）` : ''}`,
          link: `/reports/${form.id}?periodStart=${periodStart}`,
          email: true,
          // 手動提醒每次都送；排程提醒每期每校一次
          dedupeKey: by ? undefined : `report:${form.id}:${periodStart}:${b.id}`,
        });
        if (n > 0) count++;
      }
      return count;
    });
  }

  private currentPeriod(form: { period: FormRow['period']; startDate: Date }): string {
    const rule = ruleOf(form);
    return periodContaining(rule, todayTaipei()) ?? rule.startDate;
  }

  private periodInfo(form: FormRow, periodStart?: string): ReportPeriodInfoDto {
    const rule = ruleOf(form);
    const p = periodStart ?? this.currentPeriod(form);
    if (!isPeriodStart(rule, p)) throw invalid('期別起始日不正確');
    if (p > this.currentPeriod(form)) throw invalid('不能回報未來的期別');
    return {
      periodStart: p,
      periodEnd: periodEnd(rule, p),
      previousPeriodStart: shiftPeriod(rule, p, -1),
      lastYearPeriodStart: lastYearPeriod(rule, p),
    };
  }

  private async valuesFor(formId: string, branchIds: string[], periods: string[]) {
    const subs = await this.prisma.reportSubmission.findMany({
      where: { formId, branchId: { in: branchIds }, periodStart: { in: periods.map(dateOnly) } },
      include: { values: true },
    });
    return new Map(
      subs.map((s) => [
        `${s.branchId}:${formatDate(s.periodStart)}`,
        {
          submittedAt: s.updatedAt.toISOString(),
          values: new Map(s.values.map((v) => [v.itemId, v.value])),
        },
      ]),
    );
  }

  private async getForm(id: string): Promise<ReportFormDto> {
    return toFormDto(
      await this.prisma.reportForm.findUniqueOrThrow({ where: { id }, include: formInclude }),
    );
  }

  private async ownForm(user: AuthUser, id: string): Promise<FormRow> {
    const form = await this.prisma.reportForm.findUnique({ where: { id }, include: formInclude });
    if (!form || (form.createdById !== user.id && !isHqAdmin(user))) {
      throw notFound('找不到這張回報表');
    }
    return form;
  }

  private async branchForm(branchId: string, formId: string): Promise<FormRow> {
    const form = await this.prisma.reportForm.findFirst({
      where: { id: formId, branches: { some: { branchId } } },
      include: formInclude,
    });
    if (!form) throw notFound('找不到這張回報表');
    return form;
  }

  /** 總部可指定任何分校；區主任只能指定自己負責的分校。 */
  private async assertBranches(user: AuthUser, ids: string[]): Promise<string[]> {
    const unique = [...new Set(ids)];
    if (!isHqAdmin(user)) {
      const mine = regionBranchIds(user);
      if (mine.length === 0) throw forbidden('只有總部或區主任可以設定數據回報');
      if (unique.some((id) => !mine.includes(id))) throw forbidden('有分校不在你負責的範圍內');
    }
    const count = await this.prisma.branch.count({ where: { id: { in: unique }, active: true } });
    if (count !== unique.length) throw unprocessable('有分校不存在或已停用');
    return unique;
  }

  private assertUniqueLabels(labels: string[]): void {
    const trimmed = labels.map((l) => l.trim());
    if (new Set(trimmed).size !== trimmed.length) throw invalid('回報項目名稱不可重複');
  }
}

function compare(
  form: FormRow,
  get: (periodStart: string) => Map<string, number> | undefined,
  info: ReportPeriodInfoDto,
): ReportValueCompareDto[] {
  const cur = get(info.periodStart);
  const prev = get(info.previousPeriodStart);
  const ly = get(info.lastYearPeriodStart);
  return form.items.map((i) => ({
    itemId: i.id,
    value: cur?.get(i.id) ?? null,
    previous: prev?.get(i.id) ?? null,
    lastYear: ly?.get(i.id) ?? null,
  }));
}

function toFormDto(f: FormRow): ReportFormDto {
  const rule = ruleOf(f);
  return {
    id: f.id,
    name: f.name,
    period: f.period,
    startDate: rule.startDate,
    active: f.active,
    createdByName: f.createdBy.name,
    items: f.items.map((i) => ({ id: i.id, label: i.label, unit: i.unit })),
    branches: f.branches
      .map((b) => b.branch)
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((b) => ({ id: b.id, name: b.name })),
    currentPeriodStart: periodContaining(rule, todayTaipei()) ?? rule.startDate,
  };
}
