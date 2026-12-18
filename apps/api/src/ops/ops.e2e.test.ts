/**
 * 任務與數據回報的端對端測試（連線到 DATABASE_URL 的資料庫）。
 */
import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '@erp/db';
import { toTaipeiDateString } from '@erp/shared';
import { AppModule } from '../app.module';
import { DEV_USER_HEADER } from '../common/auth/authentication.service';
import { JobsService } from '../common/notifications/jobs.service';
import { OpsReminderJobs } from './ops-reminder.jobs';
import { addMonths } from './shared';
import { TaskReminderJob } from './task-reminder.job';

process.env.DEV_AUTH = 'true';

const prisma = createPrismaClient();
const tag = `op${Date.now()}`;
let app: INestApplication;
const ids = {} as Record<
  | 'b1'
  | 'b2'
  | 'b3'
  | 'hq'
  | 'rm'
  | 'mgr1'
  | 'staff2'
  | 'leader'
  | 'tUser'
  | 'tUser2'
  | 'teacher'
  | 'teacher2'
  | 'region'
  | 'team'
  | 'task'
  | 'form',
  string
>;

const as = (userId: string, extra: Record<string, string> = {}) => ({
  [DEV_USER_HEADER]: userId,
  ...extra,
});
const api = () => request(app.getHttpServer());
const today = toTaipeiDateString(new Date());
const thisMonth = today.slice(0, 7);
const prevMonth = addMonths(thisMonth, -1);

beforeAll(async () => {
  const user = (name: string) =>
    prisma.user.create({ data: { email: `${tag}-${name}@example.com`, name: `${tag}${name}` } });
  const branch = async (n: string) =>
    (
      await prisma.branch.create({
        data: { code: `${tag}-${n}`, name: `${tag}分校${n}`, county: '臺北市' },
      })
    ).id;
  ids.b1 = await branch('1');
  ids.b2 = await branch('2');
  ids.b3 = await branch('3');
  for (const n of ['hq', 'rm', 'mgr1', 'staff2', 'leader', 'tUser', 'tUser2'] as const) {
    ids[n] = (await user(n)).id;
  }
  await prisma.userBranchRole.createMany({
    data: [
      { userId: ids.hq, branchId: null, role: 'HQ_ADMIN' },
      { userId: ids.rm, branchId: ids.b1, role: 'REGION_MANAGER' },
      { userId: ids.rm, branchId: ids.b2, role: 'REGION_MANAGER' },
      { userId: ids.mgr1, branchId: ids.b1, role: 'BRANCH_MANAGER' },
      { userId: ids.staff2, branchId: ids.b2, role: 'STAFF' },
      { userId: ids.leader, branchId: null, role: 'TEAM_LEADER' },
      { userId: ids.tUser, branchId: ids.b1, role: 'TEACHER' },
      { userId: ids.tUser2, branchId: ids.b1, role: 'TEACHER' },
    ],
  });
  ids.teacher = (
    await prisma.teacher.create({ data: { name: `${tag}王老師`, userId: ids.tUser } })
  ).id;
  ids.teacher2 = (
    await prisma.teacher.create({ data: { name: `${tag}李老師`, userId: ids.tUser2 } })
  ).id;
  ids.region = (await prisma.region.create({ data: { name: `${tag}區` } })).id;
  ids.team = (
    await prisma.team.create({
      data: {
        regionId: ids.region,
        schoolLevel: 'JUNIOR',
        subject: '數學',
        name: `${tag}國中數學`,
        leaderId: ids.leader,
      },
    })
  ).id;
  await prisma.teamMember.createMany({
    data: [
      { teamId: ids.team, teacherId: ids.teacher },
      { teamId: ids.team, teacherId: ids.teacher2 },
    ],
  });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app?.close();
  const users = await prisma.user.findMany({
    where: { email: { startsWith: tag } },
    select: { id: true },
  });
  const userIds = users.map((u) => u.id);
  await prisma.teacherMonthlyReport.deleteMany({ where: { teamId: ids.team } });
  await prisma.reportSubmission.deleteMany({ where: { form: { createdById: { in: userIds } } } });
  await prisma.reportForm.deleteMany({ where: { createdById: { in: userIds } } });
  await prisma.taskAssignment.deleteMany({ where: { task: { createdById: { in: userIds } } } });
  await prisma.task.deleteMany({ where: { createdById: { in: userIds } } });
  await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.emailOutbox.deleteMany({ where: { to: { startsWith: tag } } });
  await prisma.teamMember.deleteMany({ where: { teamId: ids.team } });
  await prisma.team.deleteMany({ where: { id: ids.team } });
  await prisma.teacher.deleteMany({ where: { id: { in: [ids.teacher, ids.teacher2] } } });
  await prisma.region.deleteMany({ where: { id: ids.region } });
  await prisma.userBranchRole.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.branch.deleteMany({ where: { id: { in: [ids.b1, ids.b2, ids.b3] } } });
  await prisma.$disconnect();
});

describe('任務分派', () => {
  it('可指派的對象依角色而定', async () => {
    const rm = await api().get('/tasks/targets').set(as(ids.rm)).expect(200);
    expect(rm.body.branches.map((b: { id: string }) => b.id).sort()).toEqual(
      [ids.b1, ids.b2].sort(),
    );
    expect(rm.body.teams).toEqual([]);
    const leader = await api().get('/tasks/targets').set(as(ids.leader)).expect(200);
    expect(leader.body.teachers.map((t: { userId: string }) => t.userId).sort()).toEqual(
      [ids.tUser, ids.tUser2].sort(),
    );
    const teacher = await api().get('/tasks/targets').set(as(ids.tUser)).expect(200);
    expect(teacher.body).toEqual({ branches: [], teams: [], teachers: [] });
  });

  it('區主任只能指派自己負責的分校；定期繳交一次建立多筆', async () => {
    await api()
      .post('/tasks')
      .set(as(ids.rm))
      .send({ title: '上傳考卷', dueAts: ['2030-10-31T23:59:00+08:00'], branchIds: [ids.b3] })
      .expect(403);
    const res = await api()
      .post('/tasks')
      .set(as(ids.rm))
      .send({
        title: '上傳月考考卷',
        link: 'https://drive.example.com/upload',
        dueAts: ['2030-12-15T23:59:00+08:00', '2030-10-31T23:59:00+08:00'],
        branchIds: [ids.b1, ids.b2],
      })
      .expect(201);
    expect(res.body.map((t: { dueAt: string }) => t.dueAt)).toEqual([
      '2030-10-31T15:59:00.000Z',
      '2030-12-15T15:59:00.000Z',
    ]);
    ids.task = res.body[0].id;
    const inbox = await api().get('/me/notifications').set(as(ids.mgr1)).expect(200);
    expect(inbox.body.items[0].kind).toBe('task.assigned');
  });

  it('分校的班主任與行政看得到自己分校的任務並繳交，指派者收到通知', async () => {
    const mine = await api().get('/me/tasks').set(as(ids.staff2)).expect(200);
    expect(mine.body).toHaveLength(2);
    expect(mine.body[0].targetName).toBe(`${tag}分校2`);
    const assignmentId = mine.body[0].assignmentId;
    await api().post(`/me/tasks/${assignmentId}/submit`).set(as(ids.mgr1)).send({}).expect(404);
    const done = await api()
      .post(`/me/tasks/${assignmentId}/submit`)
      .set(as(ids.staff2))
      .send({ note: '已上傳', link: 'https://drive.example.com/file' })
      .expect(200);
    expect(done.body.submittedByName).toBe(`${tag}staff2`);
    await api().post(`/me/tasks/${assignmentId}/submit`).set(as(ids.staff2)).send({}).expect(409);

    const detail = await api().get(`/tasks/${ids.task}`).set(as(ids.rm)).expect(200);
    expect(detail.body).toMatchObject({ total: 2, submitted: 1 });
    await api().get(`/tasks/${ids.task}`).set(as(ids.mgr1)).expect(404);
    const rmInbox = await api().get('/me/notifications').set(as(ids.rm)).expect(200);
    expect(rmInbox.body.items[0].kind).toBe('task.submitted');

    await api().post(`/me/tasks/${assignmentId}/unsubmit`).set(as(ids.staff2)).expect(200);
  });

  it('團隊負責人指派給講師；講師只看得到自己的', async () => {
    await api()
      .post('/tasks')
      .set(as(ids.leader))
      .send({ title: '交講義', dueAts: ['2030-09-01T12:00:00+08:00'], userIds: [ids.tUser] })
      .expect(201);
    await api()
      .post('/tasks')
      .set(as(ids.leader))
      .send({ title: '交講義', dueAts: ['2030-09-01T12:00:00+08:00'], branchIds: [ids.b1] })
      .expect(403);
    const t1 = await api().get('/me/tasks').set(as(ids.tUser)).expect(200);
    expect(t1.body.map((t: { title: string }) => t.title)).toEqual(['交講義']);
    expect(t1.body[0].targetName).toBe('我');
    expect((await api().get('/me/tasks').set(as(ids.tUser2))).body).toEqual([]);
  });

  it('截止前兩週通知負責人；逾期未繳通知指派者（各只一次）', async () => {
    const jobs = app.get(JobsService);
    const due = new Date('2030-10-31T15:59:00Z');
    await jobs.runNow(TaskReminderJob.NAME, new Date(due.getTime() - 10 * 86_400_000));
    await jobs.runNow(TaskReminderJob.NAME, new Date(due.getTime() - 9 * 86_400_000));
    const soon = await prisma.notification.findMany({
      where: { userId: ids.mgr1, kind: 'task.due_soon' },
    });
    expect(soon).toHaveLength(1);
    await jobs.runNow(TaskReminderJob.NAME, new Date(due.getTime() + 3_600_000));
    await jobs.runNow(TaskReminderJob.NAME, new Date(due.getTime() + 7_200_000));
    const overdue = await prisma.notification.findMany({
      where: { userId: ids.rm, kind: 'task.overdue' },
    });
    expect(overdue).toHaveLength(2); // 兩間分校都還沒繳交
  });

  it('取消後負責人看不到', async () => {
    await api().post(`/tasks/${ids.task}/cancel`).set(as(ids.rm)).expect(200);
    const mine = await api().get('/me/tasks').set(as(ids.mgr1)).expect(200);
    expect(mine.body.map((t: { taskId: string }) => t.taskId)).not.toContain(ids.task);
  });
});

describe('數據回報', () => {
  // 月報：起始日設在 13 個月前，才有去年同期可以比較
  const start = `${addMonths(thisMonth, -13)}-01`;
  const cur = `${thisMonth}-01`;
  const prev = `${prevMonth}-01`;
  const lastYear = `${addMonths(thisMonth, -12)}-01`;

  it('區主任設定回報表，只能指定自己負責的分校', async () => {
    const body = {
      name: `${tag}招生回報`,
      period: 'MONTHLY',
      startDate: start,
      items: [{ label: '新生', unit: '人' }, { label: '試聽' }],
      branchIds: [ids.b1, ids.b3],
    };
    await api().post('/report-forms').set(as(ids.rm)).send(body).expect(403);
    await api().post('/report-forms').set(as(ids.mgr1)).send(body).expect(403);
    const res = await api()
      .post('/report-forms')
      .set(as(ids.rm))
      .send({ ...body, branchIds: [ids.b1, ids.b2] })
      .expect(201);
    ids.form = res.body.id;
    expect(res.body.currentPeriodStart).toBe(cur);
    expect(res.body.items.map((i: { label: string }) => i.label)).toEqual(['新生', '試聽']);
  });

  it('分校回報，並自動比較上一期與去年同期', async () => {
    const tasks = await api()
      .get('/report-submissions')
      .set(as(ids.mgr1, { 'x-branch-id': ids.b1 }))
      .expect(200);
    const t = tasks.body.find((x: { form: { id: string } }) => x.form.id === ids.form);
    expect(t.submitted).toBe(false);
    expect(t.missingPeriods[0]).toBe(cur);
    const [newbie, trial] = t.form.items.map((i: { id: string }) => i.id);
    const put = (periodStart: string, a: number, b: number) =>
      api()
        .put(`/report-submissions/${ids.form}`)
        .set(as(ids.mgr1, { 'x-branch-id': ids.b1 }))
        .send({
          periodStart,
          values: [
            { itemId: newbie, value: a },
            { itemId: trial, value: b },
          ],
        });
    await put(lastYear, 8, 20).expect(200);
    await put(prev, 10, 30).expect(200);
    const res = await put(cur, 12, 25).expect(200);
    expect(res.body.values[0]).toEqual({ itemId: newbie, value: 12, previous: 10, lastYear: 8 });
    // 修改同一期
    await put(cur, 13, 25).expect(200);
    await put(`${thisMonth}-02`, 1, 1).expect(400);
    await put(`${addMonths(thisMonth, 1)}-01`, 1, 1).expect(400);
    // 其他分校不能回報這張表以外的分校；沒被指定的分校看不到
    await api()
      .get(`/report-submissions/${ids.form}`)
      .set(as(ids.hq, { 'x-branch-id': ids.b3 }))
      .expect(404);
  });

  it('區主任看各分校回報與加總，並提醒未回報的分校', async () => {
    const res = await api().get(`/report-forms/${ids.form}/overview`).set(as(ids.rm)).expect(200);
    expect(res.body.periodStart).toBe(cur);
    const b1 = res.body.rows.find((r: { branchId: string }) => r.branchId === ids.b1);
    const b2 = res.body.rows.find((r: { branchId: string }) => r.branchId === ids.b2);
    expect(b1.values[0]).toMatchObject({ value: 13, previous: 10, lastYear: 8 });
    expect(b2.submittedAt).toBeNull();
    expect(res.body.totals[0]).toMatchObject({ value: 13, previous: 10, lastYear: 8 });
    await api().get(`/report-forms/${ids.form}/overview`).set(as(ids.mgr1)).expect(404);

    const remind = await api().post(`/report-forms/${ids.form}/remind`).set(as(ids.rm)).expect(200);
    expect(remind.body.branches).toBe(1);
    const inbox = await api().get('/me/notifications').set(as(ids.staff2)).expect(200);
    expect(inbox.body.items[0].kind).toBe('report.missing');
  });

  it('排程提醒上一期未回報的分校（每期每校一次）', async () => {
    const jobs = app.get(JobsService);
    await jobs.runNow(OpsReminderJobs.REPORTS);
    await jobs.runNow(OpsReminderJobs.REPORTS);
    const n = await prisma.notification.count({
      where: { userId: ids.staff2, kind: 'report.missing', title: { contains: `${tag}招生回報` } },
    });
    expect(n).toBe(2); // 手動 1 次 + 排程 1 次（分校 2 上一期也沒回報）
  });

  it('修改回報項目：改名保留數據，移除的項目停用', async () => {
    const form = (await api().get('/report-forms').set(as(ids.rm))).body.find(
      (f: { id: string }) => f.id === ids.form,
    );
    const [newbie] = form.items;
    const res = await api()
      .patch(`/report-forms/${ids.form}`)
      .set(as(ids.rm))
      .send({ items: [{ id: newbie.id, label: '新生人數', unit: '人' }, { label: '留班' }] })
      .expect(200);
    expect(res.body.items.map((i: { label: string }) => i.label)).toEqual(['新生人數', '留班']);
    const ov = await api().get(`/report-forms/${ids.form}/overview`).set(as(ids.rm)).expect(200);
    expect(ov.body.totals[0].value).toBe(13);
  });
});

describe('團隊月報', () => {
  it('講師繳交月報；不是團隊成員或未來月份不行', async () => {
    const mine = await api().get('/me/monthly-reports').set(as(ids.tUser)).expect(200);
    expect(mine.body).toEqual([
      { teamId: ids.team, teamName: `${tag}國中數學`, month: prevMonth, report: null },
    ]);
    const save = (user: string, month: string, students: number, retained = 10) =>
      api()
        .put('/me/monthly-reports')
        .set(as(user))
        .send({ teamId: ids.team, month, students, trials: 3, retained });
    await save(ids.tUser, prevMonth, 30).expect(200);
    await save(ids.tUser, addMonths(prevMonth, -12), 35).expect(200);
    await save(ids.tUser2, prevMonth, 20, 15).expect(200);
    await save(ids.tUser, addMonths(thisMonth, 1), 1).expect(400);
    await save(ids.tUser, prevMonth, 5, 6).expect(400);
    await save(ids.mgr1, prevMonth, 5).expect(404);
  });

  it('團隊負責人看每位講師與團隊加總、去年同月與趨勢', async () => {
    const res = await api()
      .get('/team/monthly-reports')
      .set(as(ids.leader, { 'x-team-id': ids.team }))
      .expect(200);
    expect(res.body.totals).toEqual({ students: 50, trials: 6, retained: 25 });
    expect(res.body.lastYearTotals).toEqual({ students: 35, trials: 3, retained: 10 });
    expect(res.body.rows).toHaveLength(2);
    const trend = await api()
      .get('/team/monthly-reports/trend')
      .set(as(ids.leader, { 'x-team-id': ids.team }))
      .expect(200);
    expect(trend.body).toHaveLength(12);
    expect(trend.body[11]).toMatchObject({ month: prevMonth, students: 50, reporters: 2 });
  });

  it('總部數據統整：團隊落後去年同月、講師排名', async () => {
    const res = await api()
      .get(`/monthly-report-stats?regionId=${ids.region}`)
      .set(as(ids.hq))
      .expect(200);
    expect(res.body.teams).toHaveLength(1);
    expect(res.body.teams[0]).toMatchObject({
      students: 50,
      reporters: 2,
      teachers: 2,
      behind: false,
    });
    expect(
      res.body.teachers.map((t: { teacherName: string; rank: number }) => [t.rank, t.teacherName]),
    ).toEqual([
      [1, `${tag}王老師`],
      [2, `${tag}李老師`],
    ]);
    expect(res.body.teachers[0]).toMatchObject({
      lastYearStudents: 35,
      behind: true,
      retentionBasisPoints: 3333,
    });
    await api().get('/monthly-report-stats').set(as(ids.leader)).expect(403);
  });

  it('每月 1～7 日提醒還沒繳交上個月月報的講師', async () => {
    const jobs = app.get(JobsService);
    // 以「下個月 3 日」執行：這個月兩位講師都還沒繳交
    const nextMonth3 = new Date(`${addMonths(thisMonth, 1)}-03T02:00:00Z`);
    await jobs.runNow(OpsReminderJobs.MONTHLY, nextMonth3);
    await jobs.runNow(OpsReminderJobs.MONTHLY, nextMonth3);
    const n = await prisma.notification.count({
      where: { userId: { in: [ids.tUser, ids.tUser2] }, kind: 'monthly_report.missing' },
    });
    expect(n).toBe(2);
    expect(await jobs.runNow(OpsReminderJobs.MONTHLY, new Date(`${thisMonth}-15T02:00:00Z`))).toBe(
      0,
    );
  });
});
