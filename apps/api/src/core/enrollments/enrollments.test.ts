/**
 * 報名、插班、退班的端對端測試，包含事件在同一個交易內處理的行為。
 * 測試資料使用隨機代碼建立，測試結束時刪除。
 */
import 'reflect-metadata';
import { INestApplication, Injectable } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPrismaClient } from '@erp/db';
import { AppModule } from '../../app.module';
import { DEV_USER_HEADER } from '../../common/auth/authentication.service';
import { type DomainEvent, OnDomainEvent } from '../../common/events/domain-event-bus';

process.env.DEV_AUTH = 'true';

const prisma = createPrismaClient();
const tag = `e${Date.now()}`;
let app: INestApplication;
const ids = {} as Record<
  'tpe' | 'ntp' | 'staff' | 'ntpStaff' | 'teacher' | 'course' | 'klass' | 'ntpClass',
  string
>;
const students: string[] = [];
const teacherIds: string[] = [];

/** 模擬帳務模組的訂閱者：記錄收到的事件；failNext 時丟出錯誤讓交易回復。 */
@Injectable()
class FakeBillingSubscriber {
  created: DomainEvent<'enrollment.created'>['payload'][] = [];
  withdrawn: DomainEvent<'enrollment.withdrawn'>['payload'][] = [];
  failNext = false;

  @OnDomainEvent('enrollment.created')
  async onCreated(event: DomainEvent<'enrollment.created'>) {
    // 訂閱者在同一個交易內看得到剛建立的報名
    const e = await event.tx.enrollment.findUnique({ where: { id: event.payload.enrollmentId } });
    if (!e) throw new Error('subscriber cannot see enrollment in tx');
    if (this.failNext) {
      this.failNext = false;
      throw new Error('billing failed');
    }
    this.created.push(event.payload);
  }

  @OnDomainEvent('enrollment.withdrawn')
  onWithdrawn(event: DomainEvent<'enrollment.withdrawn'>) {
    this.withdrawn.push(event.payload);
  }
}

const as = (userId: string, branchId?: string) => {
  const h: Record<string, string> = { [DEV_USER_HEADER]: userId };
  if (branchId) h['x-branch-id'] = branchId;
  return h;
};
const http = () => request(app.getHttpServer());
const tpe = () => as(ids.staff, ids.tpe);
let billing: FakeBillingSubscriber;

async function newStudent(name: string) {
  const s = await prisma.student.create({ data: { code: `${tag}-${name}`, name } });
  students.push(s.id);
  return s.id;
}

async function newClass(
  branchId: string,
  code: string,
  opts: { capacity?: number; termStart?: string; status?: 'PLANNED' | 'OPEN' | 'CLOSED' } = {},
) {
  const k = await prisma.class.create({
    data: {
      branchId,
      courseId: ids.course,
      code,
      name: code,
      termStart: new Date(`${opts.termStart ?? '2999-01-01'}T00:00:00Z`),
      termEnd: new Date('2999-12-31T00:00:00Z'),
      totalSessions: 12,
      capacity: opts.capacity ?? 30,
      status: opts.status ?? 'OPEN',
      // 報名時帳務模組依預設收費方案開帳單（#13），沒有方案會拒絕報名
      feePlans: {
        create: {
          name: '一般',
          isDefault: true,
          items: { create: [{ kind: 'TUITION', name: '學費', amount: 12000 }] },
        },
      },
    },
  });
  return k.id;
}

const enroll = (classId: string, body: object, headers = tpe()) =>
  http().post(`/classes/${classId}/enrollments`).set(headers).send(body);

beforeAll(async () => {
  const branch = (code: string) =>
    prisma.branch.create({ data: { code: `${tag}-${code}`, name: code, county: '臺北市' } });
  const user = (name: string) =>
    prisma.user.create({ data: { email: `${tag}-${name}@example.com`, name } });
  ids.tpe = (await branch('TPE')).id;
  ids.ntp = (await branch('NTP')).id;
  ids.staff = (await user('staff')).id;
  ids.ntpStaff = (await user('ntp-staff')).id;
  ids.teacher = (await user('teacher')).id;
  await prisma.userBranchRole.createMany({
    data: [
      { userId: ids.staff, branchId: ids.tpe, role: 'STAFF' },
      { userId: ids.ntpStaff, branchId: ids.ntp, role: 'STAFF' },
      { userId: ids.teacher, branchId: ids.tpe, role: 'TEACHER' },
    ],
  });
  ids.course = (
    await prisma.course.create({ data: { code: `${tag}-C`, name: 'c', subject: 's' } })
  ).id;
  ids.klass = await newClass(ids.tpe, 'TPE-A', { capacity: 2 });
  ids.ntpClass = await newClass(ids.ntp, 'NTP-A');

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
    providers: [FakeBillingSubscriber],
  }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
  billing = app.get(FakeBillingSubscriber);
});

beforeEach(() => {
  billing.created = [];
  billing.withdrawn = [];
  billing.failNext = false;
});

afterAll(async () => {
  await app?.close();
  const branchIds = [ids.tpe, ids.ntp];
  const userIds = [ids.staff, ids.ntpStaff, ids.teacher];
  await prisma.auditLog.deleteMany({ where: { userId: { in: userIds } } });
  // 帳務模組（#13）報名時會開帳單；帳單明細只新增不刪除（trigger），帳單也就刪不掉。
  // 有帳單時保留這次測試的資料（分校、班級、學生代碼都含唯一的 tag，不影響其他測試）。
  const invoices = await prisma.invoice.count({ where: { branchId: { in: branchIds } } });
  if (invoices === 0) {
    const classIds = (
      await prisma.class.findMany({ where: { branchId: { in: branchIds } }, select: { id: true } })
    ).map((c) => c.id);
    await prisma.feePlanItem.deleteMany({ where: { feePlan: { classId: { in: classIds } } } });
    await prisma.feePlan.deleteMany({ where: { classId: { in: classIds } } });
    await prisma.enrollment.deleteMany({ where: { branchId: { in: branchIds } } });
    await prisma.session.deleteMany({ where: { branchId: { in: branchIds } } });
    await prisma.teacher.deleteMany({ where: { id: { in: teacherIds } } });
    await prisma.class.deleteMany({ where: { id: { in: classIds } } });
    await prisma.course.deleteMany({ where: { id: ids.course } });
    await prisma.student.deleteMany({ where: { id: { in: students } } });
    await prisma.userBranchRole.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.branch.deleteMany({ where: { id: { in: branchIds } } });
  }
  await prisma.$disconnect();
});

describe('報名', () => {
  let studentId: string;
  let enrollmentId: string;

  it('報名成功，發出 enrollment.created（開班前報名預設從第 1 堂開始）', async () => {
    studentId = await newStudent('小明');
    const res = await enroll(ids.klass, { studentId }).expect(201);
    enrollmentId = res.body.id;
    expect(res.body).toMatchObject({
      branchId: ids.tpe,
      classId: ids.klass,
      studentId,
      status: 'ACTIVE',
      startSessionSeq: 1,
      studentName: '小明',
      classCode: 'TPE-A',
    });
    expect(billing.created).toEqual([
      {
        enrollmentId,
        studentId,
        classId: ids.klass,
        branchId: ids.tpe,
        startSessionSeq: 1,
        actorUserId: ids.staff,
      },
    ]);
    const log = await prisma.auditLog.findFirst({
      where: { entity: 'enrollments', entityId: enrollmentId, action: 'create' },
    });
    expect(log).toMatchObject({ userId: ids.staff, branchId: ids.tpe });
  });

  it('不可重複報名同一班', async () => {
    const res = await enroll(ids.klass, { studentId }).expect(409);
    expect(res.body.details.enrollmentId).toBe(enrollmentId);
    expect(billing.created).toEqual([]);
  });

  it('額滿 → 409', async () => {
    await enroll(ids.klass, { studentId: await newStudent('甲') }).expect(201);
    const res = await enroll(ids.klass, { studentId: await newStudent('乙') }).expect(409);
    expect(res.body.message).toContain('額滿');
  });

  it('同時報名最後一個名額，只有一人成功', async () => {
    const classId = await newClass(ids.tpe, 'TPE-RACE', { capacity: 1 });
    const ids5 = await Promise.all([1, 2, 3, 4, 5].map((i) => newStudent(`並行${i}`)));
    const results = await Promise.all(ids5.map((s) => enroll(classId, { studentId: s })));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
    expect(await prisma.enrollment.count({ where: { classId } })).toBe(1);
  });

  it('班級不是 OPEN 不能報名', async () => {
    const planned = await newClass(ids.tpe, 'TPE-PLAN', { status: 'PLANNED' });
    const closed = await newClass(ids.tpe, 'TPE-CLOSED', { status: 'CLOSED' });
    const s = await newStudent('丙');
    expect((await enroll(planned, { studentId: s }).expect(409)).body.message).toContain(
      '尚未開班',
    );
    expect((await enroll(closed, { studentId: s }).expect(409)).body.message).toContain('已結業');
  });

  it('其他分校的班級 → 404；老師不能報名', async () => {
    const s = await newStudent('丁');
    await enroll(ids.ntpClass, { studentId: s }).expect(404);
    await enroll(ids.klass, { studentId: s }, as(ids.teacher, ids.tpe)).expect(403);
  });

  it('停用的學生不能報名', async () => {
    const s = await newStudent('停用');
    await prisma.student.update({ where: { id: s }, data: { active: false } });
    const classId = await newClass(ids.tpe, 'TPE-INACTIVE');
    await enroll(classId, { studentId: s }).expect(422);
  });

  it('訂閱者失敗時整筆報名回復，不留下報名與稽核紀錄', async () => {
    const classId = await newClass(ids.tpe, 'TPE-FAIL');
    const s = await newStudent('回復');
    billing.failNext = true;
    await enroll(classId, { studentId: s }).expect(500);
    expect(await prisma.enrollment.count({ where: { classId } })).toBe(0);
    expect(
      await prisma.auditLog.count({
        where: { entity: 'enrollments', after: { path: ['classId'], equals: classId } },
      }),
    ).toBe(0);
  });
});

describe('插班', () => {
  let classId: string;

  beforeAll(async () => {
    classId = await newClass(ids.tpe, 'TPE-STARTED', { termStart: '2020-01-01' });
  });

  it('指定從第幾堂開始，事件帶出 startSessionSeq', async () => {
    const s = await newStudent('插班');
    const res = await enroll(classId, { studentId: s, startSessionSeq: 5 }).expect(201);
    expect(res.body.startSessionSeq).toBe(5);
    expect(billing.created[0]?.startSessionSeq).toBe(5);
  });

  /**
   * 建立課堂（排課模組的資料，測試直接寫入）。每次用新的老師，避免不同案例的課堂時段互相衝突。
   * days：相對於現在的天數（負數為過去）。
   */
  async function createSessions(
    forClassId: string,
    specs: { seq: number; days: number; status?: 'CANCELLED'; isMakeup?: boolean }[],
  ) {
    const teacher = await prisma.teacher.create({ data: { name: `${tag}老師` } });
    teacherIds.push(teacher.id);
    const at = (days: number) => new Date(Date.now() + days * 86_400_000);
    await prisma.session.createMany({
      data: specs.map(({ days, ...rest }) => ({
        classId: forClassId,
        branchId: ids.tpe,
        teacherId: teacher.id,
        startsAt: at(days),
        endsAt: new Date(at(days).getTime() + 3_600_000),
        ...rest,
      })),
    });
  }

  it('未指定堂次：預設為下一堂尚未上的課；原定時間未到的取消課堂算尚未上（之後補課沿用原堂次），補課堂不算', async () => {
    await createSessions(classId, [
      { seq: 3, days: -7 }, // 已上過
      { seq: 4, days: 1, status: 'CANCELLED' }, // 未來的取消課堂：之後補課沿用第 4 堂，所以從第 4 堂起算
      { seq: 2, days: 2, isMakeup: true }, // 補課堂沿用原堂次，不算
      { seq: 5, days: 3 },
      { seq: 6, days: 10 },
    ]);
    const s = await newStudent('插班預設');
    const res = await enroll(classId, { studentId: s }).expect(201);
    expect(res.body.startSessionSeq).toBe(4);
    expect(billing.created[0]?.startSessionSeq).toBe(4);
  });

  it('未指定堂次：原定時間已過的取消課堂不算', async () => {
    const pastCancelled = await newClass(ids.tpe, 'TPE-STARTED-PAST-CANCEL', {
      termStart: '2020-01-01',
    });
    await createSessions(pastCancelled, [
      { seq: 3, days: -7 }, // 已上過
      { seq: 4, days: -1, status: 'CANCELLED' }, // 原定時間已過、已取消：跳過
      { seq: 5, days: 3 },
    ]);
    const s = await newStudent('插班預設2');
    const res = await enroll(pastCancelled, { studentId: s }).expect(201);
    expect(res.body.startSessionSeq).toBe(5);
    expect(billing.created[0]?.startSessionSeq).toBe(5);
  });

  it('開課後找不到尚未上的課 → 422；超過總堂數 → 422', async () => {
    const noSessions = await newClass(ids.tpe, 'TPE-STARTED-EMPTY', { termStart: '2020-01-01' });
    const s = await newStudent('插班2');
    await enroll(noSessions, { studentId: s }).expect(422);
    await enroll(classId, { studentId: s, startSessionSeq: 13 }).expect(422);
    await enroll(classId, { studentId: s, startSessionSeq: 0 }).expect(400);
  });
});

describe('退班與查詢', () => {
  let classId: string;
  let studentId: string;
  let enrollmentId: string;

  beforeAll(async () => {
    classId = await newClass(ids.tpe, 'TPE-W');
    studentId = await newStudent('退班生');
    enrollmentId = (await enroll(classId, { studentId }).expect(201)).body.id;
  });

  it('退班：狀態改為 WITHDRAWN 並發出 enrollment.withdrawn', async () => {
    const res = await http()
      .post(`/enrollments/${enrollmentId}/withdraw`)
      .set(tpe())
      .send({ reason: '家長要求' })
      .expect(200);
    expect(res.body.status).toBe('WITHDRAWN');
    expect(res.body.endedAt).toBeTruthy();
    expect(billing.withdrawn).toEqual([
      {
        enrollmentId,
        studentId,
        classId,
        branchId: ids.tpe,
        withdrawnAt: res.body.endedAt,
        actorUserId: ids.staff,
      },
    ]);
  });

  it('已退班不能再退；退班後可重新報名', async () => {
    await http().post(`/enrollments/${enrollmentId}/withdraw`).set(tpe()).send({}).expect(409);
    await enroll(classId, { studentId }).expect(201);
  });

  it('其他分校不能退班或查詢這筆報名', async () => {
    await http()
      .post(`/enrollments/${enrollmentId}/withdraw`)
      .set(as(ids.ntpStaff, ids.ntp))
      .send({})
      .expect(404);
    await http().get(`/enrollments/${enrollmentId}`).set(as(ids.ntpStaff, ids.ntp)).expect(404);
  });

  it('班級名單：可依狀態篩選，老師也可查詢', async () => {
    const all = await http()
      .get(`/classes/${classId}/enrollments`)
      .set(as(ids.teacher, ids.tpe))
      .expect(200);
    expect(all.body.total).toBe(2);
    const active = await http()
      .get(`/classes/${classId}/enrollments?status=ACTIVE`)
      .set(tpe())
      .expect(200);
    expect(active.body.items.map((e: { studentId: string }) => e.studentId)).toEqual([studentId]);
  });

  it('學生的報名紀錄只看目前分校', async () => {
    await enroll(ids.ntpClass, { studentId }, as(ids.ntpStaff, ids.ntp)).expect(201);
    const t = await http().get(`/students/${studentId}/enrollments`).set(tpe()).expect(200);
    expect(t.body.items.every((e: { branchId: string }) => e.branchId === ids.tpe)).toBe(true);
    expect(t.body.total).toBe(2);
    const n = await http()
      .get(`/students/${studentId}/enrollments`)
      .set(as(ids.ntpStaff, ids.ntp))
      .expect(200);
    expect(n.body.items.map((e: { classId: string }) => e.classId)).toEqual([ids.ntpClass]);
  });
});
