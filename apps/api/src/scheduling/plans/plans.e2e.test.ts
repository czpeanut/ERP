/**
 * 課表版本與校稿流程的端對端測試（連線到 DATABASE_URL 的資料庫）。
 * 流程：建立版本 → 分校填意願 → 總部排課 → 班部校稿 → 團隊校稿（講師回覆）→ 定稿 → 升級。
 */
import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '@erp/db';
import { AppModule } from '../../app.module';
import { purgeBillingData } from '../../billing/testing';
import { DEV_USER_HEADER } from '../../common/auth/authentication.service';
import { extractPdfText } from '../../common/pdf/pdf-text.testutil';

process.env.DEV_AUTH = 'true';

const prisma = createPrismaClient();
const tag = `pl${Date.now()}`;
let app: INestApplication;
const ids = {} as Record<
  | 'branch'
  | 'hq'
  | 'staff'
  | 'leader'
  | 'otherLeader'
  | 'teacherUser'
  | 'teacher'
  | 'region'
  | 'team'
  | 'otherTeam'
  | 'course'
  | 'room'
  | 'plan'
  | 'classG1'
  | 'classG3'
  | 'student'
  | 'nextClass',
  string
>;

const as = (userId: string, extra: Record<string, string> = {}) => ({
  [DEV_USER_HEADER]: userId,
  'x-branch-id': ids.branch,
  ...extra,
});
const api = () => request(app.getHttpServer());

beforeAll(async () => {
  const user = (name: string) =>
    prisma.user.create({ data: { email: `${tag}-${name}@example.com`, name } });
  ids.branch = (
    await prisma.branch.create({ data: { code: `${tag}-B`, name: `${tag}分校`, county: '臺北市' } })
  ).id;
  ids.hq = (await user('hq')).id;
  ids.staff = (await user('staff')).id;
  ids.leader = (await user('leader')).id;
  ids.otherLeader = (await user('leader2')).id;
  ids.teacherUser = (await user('teacher')).id;
  await prisma.userBranchRole.createMany({
    data: [
      { userId: ids.hq, branchId: null, role: 'HQ_ADMIN' },
      { userId: ids.staff, branchId: ids.branch, role: 'STAFF' },
      { userId: ids.leader, branchId: null, role: 'TEAM_LEADER' },
      { userId: ids.otherLeader, branchId: null, role: 'TEAM_LEADER' },
      { userId: ids.teacherUser, branchId: ids.branch, role: 'TEACHER' },
    ],
  });
  ids.teacher = (
    await prisma.teacher.create({ data: { name: `${tag} 王老師`, userId: ids.teacherUser } })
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
  ids.otherTeam = (
    await prisma.team.create({
      data: {
        regionId: ids.region,
        schoolLevel: 'JUNIOR',
        subject: '英文',
        name: `${tag}國中英文`,
        leaderId: ids.otherLeader,
      },
    })
  ).id;
  await prisma.teamMember.create({ data: { teamId: ids.team, teacherId: ids.teacher } });
  ids.course = (
    await prisma.course.create({ data: { code: `${tag}-M`, name: '數學', subject: '數學' } })
  ).id;
  ids.room = (
    await prisma.classroom.create({ data: { branchId: ids.branch, name: '201', capacity: 20 } })
  ).id;

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app?.close();
  const plans = await prisma.schedulePlan.findMany({ where: { branchId: ids.branch } });
  const planIds = plans.map((p) => p.id);
  // 解除鎖定後才能刪除班級與排課規則
  await prisma.schedulePlan.updateMany({
    where: { id: { in: planIds } },
    data: { status: 'DRAFTING' },
  });
  await purgeBillingData(prisma, [ids.branch]);
  await prisma.enrollment.deleteMany({ where: { branchId: ids.branch } });
  await prisma.student.deleteMany({ where: { code: { startsWith: tag } } });
  await prisma.session.deleteMany({ where: { branchId: ids.branch } });
  await prisma.classSchedule.deleteMany({ where: { class: { branchId: ids.branch } } });
  await prisma.class.updateMany({
    where: { branchId: ids.branch },
    data: { previousClassId: null },
  });
  await prisma.class.deleteMany({ where: { branchId: ids.branch } });
  await prisma.planTeamReview.deleteMany({ where: { planId: { in: planIds } } });
  await prisma.planTeacherReview.deleteMany({ where: { planId: { in: planIds } } });
  await prisma.planComment.deleteMany({ where: { planId: { in: planIds } } });
  await prisma.schedulePreference.deleteMany({ where: { planId: { in: planIds } } });
  await prisma.schedulePlan.updateMany({
    where: { id: { in: planIds } },
    data: { previousPlanId: null },
  });
  await prisma.schedulePlan.deleteMany({ where: { id: { in: planIds } } });
  await prisma.branchClosedSlot.deleteMany({ where: { branchId: ids.branch } });
  await prisma.classroom.deleteMany({ where: { branchId: ids.branch } });
  await prisma.course.deleteMany({ where: { code: { startsWith: tag } } });
  await prisma.teamMember.deleteMany({ where: { teacherId: ids.teacher } });
  await prisma.team.deleteMany({ where: { regionId: ids.region } });
  await prisma.region.deleteMany({ where: { id: ids.region } });
  await prisma.teacher.deleteMany({ where: { id: ids.teacher } });
  const userIds = [ids.hq, ids.staff, ids.leader, ids.otherLeader, ids.teacherUser];
  await prisma.userBranchRole.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.branch.deleteMany({ where: { id: ids.branch } });
  await prisma.$disconnect();
});

const classBody = (code: string, grade: number) => ({
  courseId: ids.course,
  code: `2027S-${code}`,
  name: `2027 春季 國${['一', '二', '三'][grade - 1]}數學 ${code} 班`,
  termStart: '2027-02-15',
  termEnd: '2027-06-30',
  totalSessions: 4,
  capacity: 20,
  planId: ids.plan,
  schoolLevel: 'JUNIOR',
  grade,
});
const rule = (weekday: number, startMinute: number, endMinute: number) => ({
  weekday,
  startMinute,
  endMinute,
  teacherId: ids.teacher,
  classroomId: ids.room,
  effectiveFrom: '2027-02-15',
});

describe('排課中', () => {
  it('只有總部能建立版本；同一分校同一學期只能一份', async () => {
    const body = { branchId: ids.branch, term: '2027S', name: '2027 春季課表' };
    expect((await api().post('/schedule-plans').set(as(ids.staff)).send(body)).status).toBe(403);
    const res = await api().post('/schedule-plans').set(as(ids.hq)).send(body);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ status: 'DRAFTING', branchName: `${tag}分校`, classCount: 0 });
    ids.plan = res.body.id;
    const dup = await api().post('/schedule-plans').set(as(ids.hq)).send(body);
    expect(dup.status).toBe(409);
  });

  it('分校填排課意願；同一時段重複 → 422', async () => {
    const res = await api()
      .put(`/schedule-plans/${ids.plan}/preferences`)
      .set(as(ids.staff))
      .send({
        items: [
          { weekday: 3, dayPart: 'EVENING', willing: true, note: '國一優先' },
          { weekday: 0, dayPart: 'MORNING', willing: false },
        ],
      });
    expect(res.status).toBe(200);
    expect(res.body.preferences).toEqual([
      { weekday: 0, dayPart: 'MORNING', willing: false, note: null },
      { weekday: 3, dayPart: 'EVENING', willing: true, note: '國一優先' },
    ]);
    const dup = await api()
      .put(`/schedule-plans/${ids.plan}/preferences`)
      .set(as(ids.staff))
      .send({
        items: [
          { weekday: 3, dayPart: 'EVENING', willing: true },
          { weekday: 3, dayPart: 'EVENING', willing: false },
        ],
      });
    expect(dup.status).toBe(422);
  });

  it('分校不能建立或修改版本內的班級；總部可以', async () => {
    const denied = await api().post('/classes').set(as(ids.staff)).send(classBody('A', 1));
    expect(denied.status).toBe(403);
    const g1 = await api().post('/classes').set(as(ids.hq)).send(classBody('A', 1));
    expect(g1.status).toBe(201);
    expect(g1.body).toMatchObject({ planId: ids.plan, schoolLevel: 'JUNIOR', grade: 1 });
    ids.classG1 = g1.body.id;
    const g3 = await api().post('/classes').set(as(ids.hq)).send(classBody('C', 3));
    ids.classG3 = g3.body.id;
    const patch = await api()
      .patch(`/classes/${ids.classG1}`)
      .set(as(ids.staff))
      .send({ capacity: 25 });
    expect(patch.status).toBe(403);
    const rule403 = await api()
      .post(`/classes/${ids.classG1}/schedules`)
      .set(as(ids.staff))
      .send(rule(3, 1140, 1260));
    expect(rule403.status).toBe(403);
  });

  it('不營業時段不能排課', async () => {
    const slot = await api()
      .post('/closed-slots')
      .set(as(ids.staff))
      .send({ weekday: 0, startMinute: 0, endMinute: 1440, note: '週日公休' });
    expect(slot.status).toBe(201);
    const res = await api()
      .post(`/classes/${ids.classG1}/schedules`)
      .set(as(ids.hq))
      .send(rule(0, 600, 720));
    expect(res.status).toBe(422);
    expect(res.body.message).toBe('這個時段分校不營業');
  });

  it('同時段班級數超過教室數時列出不足的時段', async () => {
    expect(
      (
        await api()
          .post(`/classes/${ids.classG1}/schedules`)
          .set(as(ids.hq))
          .send(rule(3, 1140, 1260))
      ).status,
    ).toBe(201);
    expect(
      (
        await api()
          .post(`/classes/${ids.classG3}/schedules`)
          .set(as(ids.hq))
          .send(rule(3, 1200, 1320))
      ).status,
    ).toBe(201);
    // 週四：G1 的規則到 3/31 結束、G3 從 4/1 開始，期間不重疊，不算教室不足
    const thu = (from: string, to: string | null) => ({
      ...rule(4, 1140, 1260),
      effectiveFrom: from,
      effectiveTo: to,
    });
    expect(
      (
        await api()
          .post(`/classes/${ids.classG1}/schedules`)
          .set(as(ids.hq))
          .send(thu('2027-02-15', '2027-03-31'))
      ).status,
    ).toBe(201);
    expect(
      (
        await api()
          .post(`/classes/${ids.classG3}/schedules`)
          .set(as(ids.hq))
          .send(thu('2027-04-01', null))
      ).status,
    ).toBe(201);
    const res = await api().get(`/schedule-plans/${ids.plan}`).set(as(ids.staff));
    expect(res.status).toBe(200);
    expect(res.body.classCount).toBe(2);
    expect(res.body.roomShortages).toEqual([
      { weekday: 3, startMinute: 1200, endMinute: 1260, needed: 2, available: 1 },
    ]);
  });

  it('排課中不能寫校稿意見；講師端顯示排課中', async () => {
    const res = await api()
      .post(`/schedule-plans/${ids.plan}/comments`)
      .set(as(ids.staff))
      .send({ body: '太早了' });
    expect(res.status).toBe(409);
    const mine = await api().get('/me/plan-schedules').set(as(ids.teacherUser));
    expect(mine.body).toEqual([
      expect.objectContaining({ planId: ids.plan, view: 'DRAFTING', entries: [], canReply: false }),
    ]);
  });
});

describe('校稿', () => {
  it('送班部校稿後連總部也不能改排課（409 PLAN_LOCKED），開班不受影響', async () => {
    const res = await api()
      .post(`/schedule-plans/${ids.plan}/submit-branch-review`)
      .set(as(ids.hq));
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('BRANCH_REVIEW');

    const add = await api()
      .post(`/classes/${ids.classG1}/schedules`)
      .set(as(ids.hq))
      .send(rule(4, 1140, 1260));
    expect(add.status).toBe(409);
    expect(add.body.code).toBe('PLAN_LOCKED');
    const rename = await api()
      .patch(`/classes/${ids.classG1}`)
      .set(as(ids.hq))
      .send({ name: '改名' });
    expect(rename.body.code).toBe('PLAN_LOCKED');
    const create = await api().post('/classes').set(as(ids.hq)).send(classBody('B', 2));
    expect(create.body.code).toBe('PLAN_LOCKED');
    expect((await api().post(`/classes/${ids.classG1}/open`).set(as(ids.staff))).status).toBe(200);
    const gen = await api()
      .post(`/classes/${ids.classG1}/sessions/generate`)
      .set(as(ids.hq))
      .send({ dryRun: true });
    expect(gen.status).toBe(409);
    expect(gen.body.message).toBe('課表版本定稿後才能展開課堂');
  });

  it('分校署名寫校稿意見，意見不可修改', async () => {
    const res = await api()
      .post(`/schedule-plans/${ids.plan}/comments`)
      .set(as(ids.staff))
      .send({ body: '週三晚上教室不夠' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ authorName: 'staff', stage: 'BRANCH_REVIEW' });
    await expect(
      prisma.planComment.update({ where: { id: res.body.id }, data: { body: '改' } }),
    ).rejects.toThrow(/ERP_PLAN_LOCKED/);
  });

  it('退回排課中後可修改，再送校稿', async () => {
    expect(
      (await api().post(`/schedule-plans/${ids.plan}/reopen`).set(as(ids.hq))).body.status,
    ).toBe('DRAFTING');
    const rooms = await prisma.classroom.create({
      data: { branchId: ids.branch, name: '202', capacity: 20 },
    });
    const detail = await api().get(`/schedule-plans/${ids.plan}`).set(as(ids.hq));
    expect(detail.body.roomShortages).toEqual([]);
    expect(rooms.id).toBeTruthy();
    expect(
      (await api().post(`/schedule-plans/${ids.plan}/submit-branch-review`).set(as(ids.hq))).status,
    ).toBe(200);
  });

  it('送團隊校稿：為有講師排在版本中的團隊建立校稿；未完成不能定稿', async () => {
    const res = await api().post(`/schedule-plans/${ids.plan}/submit-team-review`).set(as(ids.hq));
    expect(res.status).toBe(200);
    expect(res.body.teamReviews).toEqual([
      expect.objectContaining({
        teamId: ids.team,
        teacherReviewOpenedAt: null,
        completedAt: null,
        teachers: [expect.objectContaining({ teacherId: ids.teacher, reply: null })],
      }),
    ]);
    const fin = await api().post(`/schedule-plans/${ids.plan}/finalize`).set(as(ids.hq));
    expect(fin.status).toBe(409);
    const early = await api().get(`/schedule-plans/${ids.plan}/timetable-pdf`).set(as(ids.staff));
    expect(early.status).toBe(409);
  });

  it('團隊負責人勾選講師校稿前，講師看不到課；其他團隊看不到這份校稿', async () => {
    const leader = { [DEV_USER_HEADER]: ids.leader, 'x-team-id': ids.team };
    const list = await api().get('/team/plan-reviews').set(leader);
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
    const detail = await api().get(`/team/plan-reviews/${ids.plan}`).set(leader);
    expect(detail.body.entries).toHaveLength(4);
    expect(detail.body.comments).toHaveLength(1);

    const other = { [DEV_USER_HEADER]: ids.otherLeader, 'x-team-id': ids.team };
    expect((await api().get('/team/plan-reviews').set(other)).status).toBe(403);
    const otherTeam = { [DEV_USER_HEADER]: ids.otherLeader, 'x-team-id': ids.otherTeam };
    expect((await api().get(`/team/plan-reviews/${ids.plan}`).set(otherTeam)).status).toBe(404);

    const mine = await api().get('/me/plan-schedules').set(as(ids.teacherUser));
    expect(mine.body[0]).toMatchObject({ view: 'DRAFTING', entries: [] });
    const early = await api()
      .put(`/me/plan-schedules/${ids.plan}/reply`)
      .set(as(ids.teacherUser))
      .send({ reply: '可以' });
    expect(early.status).toBe(409);
  });

  it('講師校稿：講師看到課並回覆 → 團隊負責人勾選校稿完成 → 總部看到回覆並定稿', async () => {
    const leader = { [DEV_USER_HEADER]: ids.leader, 'x-team-id': ids.team };
    const open = await api().post(`/team/plan-reviews/${ids.plan}/open-teacher-review`).set(leader);
    expect(open.status).toBe(200);
    expect(open.body.review.teacherReviewOpenedAt).not.toBeNull();

    const mine = await api().get('/me/plan-schedules').set(as(ids.teacherUser));
    expect(mine.body[0]).toMatchObject({ view: 'REVIEWING', canReply: true });
    expect(mine.body[0].entries).toHaveLength(4);
    const reply = await api()
      .put(`/me/plan-schedules/${ids.plan}/reply`)
      .set(as(ids.teacherUser))
      .send({ reply: '週三 20:00 後可以' });
    expect(reply.status).toBe(200);
    expect(reply.body.reply).toBe('週三 20:00 後可以');

    const comment = await api()
      .post(`/team/plan-reviews/${ids.plan}/comments`)
      .set(leader)
      .send({ body: '王老師週三請錯開' });
    expect(comment.status).toBe(201);

    const done = await api()
      .post(`/team/plan-reviews/${ids.plan}/complete`)
      .set(leader)
      .send({ note: '已確認' });
    expect(done.status).toBe(200);
    expect(done.body.review).toMatchObject({ completedByName: 'leader', note: '已確認' });
    const late = await api()
      .put(`/me/plan-schedules/${ids.plan}/reply`)
      .set(as(ids.teacherUser))
      .send({ reply: '改' });
    expect(late.status).toBe(409);

    const hq = await api().get(`/schedule-plans/${ids.plan}`).set(as(ids.hq));
    expect(hq.body.teamReviews[0].teachers[0].reply).toBe('週三 20:00 後可以');
    const fin = await api().post(`/schedule-plans/${ids.plan}/finalize`).set(as(ids.hq));
    expect(fin.status).toBe(200);
    expect(fin.body.status).toBe('FINALIZED');
    expect(fin.body.finalizedAt).not.toBeNull();

    const after = await api().get('/me/plan-schedules').set(as(ids.teacherUser));
    expect(after.body[0]).toMatchObject({ view: 'FINALIZED', canReply: false });
    const gen = await api()
      .post(`/classes/${ids.classG1}/sessions/generate`)
      .set(as(ids.hq))
      .send({ dryRun: true });
    expect(gen.status).toBe(200);
  });
});

describe('定稿文件', () => {
  const pdf = (res: request.Response) => extractPdfText(res.body as Buffer).join('');

  it('分校課表 PDF 含課程與講師聯絡方式；邀課函含班主任聯絡方式', async () => {
    await prisma.teacher.update({ where: { id: ids.teacher }, data: { phone: '0912-345-678' } });
    await prisma.branch.update({ where: { id: ids.branch }, data: { phone: '02-2345-6789' } });
    await prisma.userBranchRole.create({
      data: { userId: ids.hq, branchId: ids.branch, role: 'BRANCH_MANAGER' },
    });

    const timetable = await api()
      .get(`/schedule-plans/${ids.plan}/timetable-pdf`)
      .set(as(ids.staff))
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(timetable.status).toBe(200);
    expect(timetable.headers['content-type']).toBe('application/pdf');
    const text = pdf(timetable);
    expect(text).toContain('2027 春季 國一數學 A 班');
    expect(text).toContain('講師聯絡方式');
    expect(text).toContain('0912-345-678');
    expect(text).toContain('02-2345-6789');

    const invitation = await api()
      .get(`/schedule-plans/${ids.plan}/invitations/${ids.teacher}/pdf`)
      .set(as(ids.staff))
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(invitation.status).toBe(200);
    const inv = pdf(invitation);
    expect(inv).toContain('邀\u3000課\u3000函');
    expect(inv).toContain(`${tag} 王老師您好`);
    expect(inv).toContain('班主任：hq');

    const own = await api()
      .get(`/me/plan-schedules/${ids.plan}/invitation-pdf`)
      .set(as(ids.teacherUser));
    expect(own.status).toBe(200);
    const notMine = await api()
      .get(`/me/plan-schedules/${ids.plan}/invitation-pdf`)
      .set(as(ids.staff));
    expect(notMine.status).toBe(403);
  });
});

describe('升級', () => {
  const feePlan = (classId: string) =>
    prisma.feePlan.create({
      data: {
        classId,
        name: '學期學費',
        isDefault: true,
        items: { create: [{ kind: 'TUITION', name: '學費', amount: 8000 }] },
      },
    });

  it('國三不複製，其餘年級 +1，沿用排課規則', async () => {
    ids.student = (
      await prisma.student.create({ data: { code: `${tag}-S1`, name: `${tag} 陳小明` } })
    ).id;
    await feePlan(ids.classG1);
    const enroll = await api()
      .post(`/classes/${ids.classG1}/enrollments`)
      .set(as(ids.staff))
      .send({ studentId: ids.student });
    expect(enroll.status).toBe(201);

    const res = await api().post(`/schedule-plans/${ids.plan}/upgrade`).set(as(ids.hq)).send({
      term: '2028S',
      name: '2028 春季課表',
      termStart: '2028-02-14',
      termEnd: '2028-06-30',
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      copiedClasses: 1,
      graduatedClasses: 1,
      skippedClasses: 0,
      skippedRules: 0,
    });
    expect(res.body.plan).toMatchObject({ status: 'DRAFTING', previousPlanId: ids.plan });

    const classes = await prisma.class.findMany({
      where: { planId: res.body.plan.id },
      include: { schedules: true },
    });
    expect(classes).toHaveLength(1);
    expect(classes[0]).toMatchObject({
      code: '2028S-A',
      name: '2027 春季 國二數學 A 班',
      grade: 2,
      status: 'PLANNED',
      previousClassId: ids.classG1,
    });
    expect(classes[0]!.schedules).toEqual([
      expect.objectContaining({
        weekday: 3,
        startMinute: 1140,
        endMinute: 1260,
        teacherId: ids.teacher,
      }),
    ]);
    ids.nextClass = classes[0]!.id;
  });

  it('結轉學生：上一學年班級的學生報名到新班級；重複結轉會列出原因', async () => {
    await feePlan(ids.nextClass);
    expect((await api().post(`/classes/${ids.nextClass}/open`).set(as(ids.staff))).status).toBe(
      200,
    );
    const res = await api()
      .post(`/classes/${ids.nextClass}/enrollments/carry-over`)
      .set(as(ids.staff));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      enrolled: [{ studentId: ids.student, studentName: `${tag} 陳小明` }],
      skipped: [],
    });
    const again = await api()
      .post(`/classes/${ids.nextClass}/enrollments/carry-over`)
      .set(as(ids.staff));
    expect(again.body.skipped).toEqual([
      { studentId: ids.student, studentName: `${tag} 陳小明`, reason: '學生已報名這個班級' },
    ]);
    const notUpgraded = await api()
      .post(`/classes/${ids.classG1}/enrollments/carry-over`)
      .set(as(ids.staff));
    expect(notUpgraded.status).toBe(422);
  });

  it('未定稿的版本不能升級', async () => {
    const plans = await api().get('/schedule-plans').set(as(ids.staff));
    const draft = plans.body.find((p: { term: string }) => p.term === '2028S');
    const res = await api()
      .post(`/schedule-plans/${draft.id}/upgrade`)
      .set(as(ids.hq))
      .send({ term: '2029S', name: 'x', termStart: '2029-02-14', termEnd: '2029-06-30' });
    expect(res.status).toBe(409);
  });
});
