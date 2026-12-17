/**
 * 老師資料與可授課時段 API 的端對端測試（連線到 DATABASE_URL 的資料庫）。
 * 測試資料以隨機代碼建立，afterAll 刪除。
 */
import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '@erp/db';
import { AppModule } from '../../app.module';
import { DEV_USER_HEADER } from '../../common/auth/authentication.service';

process.env.DEV_AUTH = 'true';

const prisma = createPrismaClient();
const tag = `a2t${Date.now()}`;
let app: INestApplication;
const ids = {} as Record<
  | 'tpe'
  | 'ntp'
  | 'hq'
  | 'staff'
  | 'teacherUser'
  | 'otherTeacherUser'
  | 'ownTeacher'
  | 'otherTeacher',
  string
>;
const createdTeacherIds: string[] = [];
let ntpRuleId = '';

beforeAll(async () => {
  const branch = (code: string) =>
    prisma.branch.create({ data: { code: `${tag}-${code}`, name: code, county: '臺北市' } });
  const user = (name: string) =>
    prisma.user.create({ data: { email: `${tag}-${name}@example.com`, name } });

  ids.tpe = (await branch('TPE')).id;
  ids.ntp = (await branch('NTP')).id;
  ids.hq = (await user('hq')).id;
  ids.staff = (await user('staff')).id;
  ids.teacherUser = (await user('teacher')).id;
  ids.otherTeacherUser = (await user('teacher2')).id;
  await prisma.userBranchRole.createMany({
    data: [
      { userId: ids.hq, branchId: null, role: 'HQ_ADMIN' },
      { userId: ids.staff, branchId: ids.tpe, role: 'STAFF' },
      { userId: ids.teacherUser, branchId: ids.tpe, role: 'TEACHER' },
      { userId: ids.teacherUser, branchId: ids.ntp, role: 'TEACHER' },
      { userId: ids.otherTeacherUser, branchId: ids.tpe, role: 'TEACHER' },
    ],
  });
  ids.ownTeacher = (
    await prisma.teacher.create({ data: { name: `${tag} 王老師`, userId: ids.teacherUser } })
  ).id;
  ids.otherTeacher = (
    await prisma.teacher.create({ data: { name: `${tag} 李老師`, userId: ids.otherTeacherUser } })
  ).id;
  createdTeacherIds.push(ids.ownTeacher, ids.otherTeacher);

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app?.close();
  await prisma.teacherAvailability.deleteMany({ where: { teacherId: { in: createdTeacherIds } } });
  await prisma.teacherAvailabilityException.deleteMany({
    where: { teacherId: { in: createdTeacherIds } },
  });
  await prisma.teacher.deleteMany({ where: { id: { in: createdTeacherIds } } });
  const userIds = [ids.hq, ids.staff, ids.teacherUser, ids.otherTeacherUser];
  await prisma.userBranchRole.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.branch.deleteMany({ where: { code: { startsWith: tag } } });
  await prisma.$disconnect();
});

const as = (userId: string, branchId?: string) => {
  const h: Record<string, string> = { [DEV_USER_HEADER]: userId };
  if (branchId) h['x-branch-id'] = branchId;
  return h;
};
const http = () => request(app.getHttpServer());

describe('老師 CRUD', () => {
  it('行政可以新增、查詢、修改老師', async () => {
    const created = await http()
      .post('/teachers')
      .set(as(ids.staff, ids.tpe))
      .send({ name: `${tag} 陳老師`, phone: '0912-345-678' })
      .expect(201);
    createdTeacherIds.push(created.body.id);
    expect(created.body).toMatchObject({
      name: `${tag} 陳老師`,
      phone: '0912-345-678',
      userId: null,
      active: true,
    });

    const list = await http()
      .get('/teachers')
      .query({ q: tag })
      .set(as(ids.staff, ids.tpe))
      .expect(200);
    expect(list.body.total).toBe(3);
    expect(list.body.items.map((t: { name: string }) => t.name)).toContain(`${tag} 陳老師`);

    const updated = await http()
      .patch(`/teachers/${created.body.id}`)
      .set(as(ids.staff, ids.tpe))
      .send({ phone: null, active: false })
      .expect(200);
    expect(updated.body).toMatchObject({ phone: null, active: false });

    const activeOnly = await http()
      .get('/teachers')
      .query({ q: tag })
      .set(as(ids.staff, ids.tpe))
      .expect(200);
    expect(activeOnly.body.total).toBe(2);
    const all = await http()
      .get('/teachers')
      .query({ q: tag, active: 'false' })
      .set(as(ids.staff, ids.tpe))
      .expect(200);
    expect(all.body.total).toBe(3);
  });

  it('藝名、學科、可上課的縣市區；可依縣市區篩選', async () => {
    const region = await prisma.region.create({ data: { name: `${tag}區` } });
    const [a1, a2] = await Promise.all(
      ['甲', '乙'].map((n) =>
        prisma.area.create({ data: { regionId: region.id, name: `${tag}${n}` } }),
      ),
    );
    try {
      const created = await http()
        .post('/teachers')
        .set(as(ids.staff, ids.tpe))
        .send({ name: `${tag} 林老師`, stageName: '阿林', subject: '數學', areaIds: [a1!.id] })
        .expect(201);
      createdTeacherIds.push(created.body.id);
      expect(created.body).toMatchObject({
        stageName: '阿林',
        subject: '數學',
        areaIds: [a1!.id],
        teams: [],
      });
      const updated = await http()
        .patch(`/teachers/${created.body.id}`)
        .set(as(ids.staff, ids.tpe))
        .send({ areaIds: [a2!.id, a2!.id], stageName: null })
        .expect(200);
      expect(updated.body).toMatchObject({ areaIds: [a2!.id], stageName: null });
      const inA2 = await http()
        .get('/teachers')
        .query({ areaId: a2!.id })
        .set(as(ids.staff, ids.tpe))
        .expect(200);
      expect(inA2.body.items.map((t: { id: string }) => t.id)).toEqual([created.body.id]);
    } finally {
      await prisma.teacherArea.deleteMany({ where: { areaId: { in: [a1!.id, a2!.id] } } });
      await prisma.area.deleteMany({ where: { regionId: region.id } });
      await prisma.region.delete({ where: { id: region.id } });
    }
  });

  it('老師不能新增老師資料', async () => {
    const res = await http()
      .post('/teachers')
      .set(as(ids.teacherUser, ids.tpe))
      .send({ name: 'x' })
      .expect(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('沒有該分校權限的行政不能修改（分校守衛）', async () => {
    await http()
      .patch(`/teachers/${ids.ownTeacher}`)
      .set(as(ids.staff, ids.ntp))
      .send({ name: 'x' })
      .expect(403);
  });

  it('同一個帳號不能關聯兩位老師', async () => {
    const res = await http()
      .post('/teachers')
      .set(as(ids.hq, ids.tpe))
      .send({ name: 'dup', userId: ids.teacherUser })
      .expect(409);
    expect(res.body.code).toBe('DUPLICATE');
  });

  it('找不到老師 → 404；ID 格式錯誤 → 400', async () => {
    const nf = await http()
      .get('/teachers/0190a000-0000-7000-8000-000000000000')
      .set(as(ids.staff, ids.tpe))
      .expect(404);
    expect(nf.body.code).toBe('NOT_FOUND');
    const bad = await http().get('/teachers/abc').set(as(ids.staff, ids.tpe)).expect(400);
    expect(bad.body.message).toBe('ID 格式錯誤');
  });

  it('GET /me/teacher 回傳自己的老師資料', async () => {
    const res = await http().get('/me/teacher').set(as(ids.teacherUser)).expect(200);
    expect(res.body.id).toBe(ids.ownTeacher);
    await http().get('/me/teacher').set(as(ids.staff)).expect(404);
  });
});

describe('可授課時段', () => {
  it('老師本人可以維護自己的每週時段，currentBranchOnly 以 x-branch-id 為準', async () => {
    const anyBranch = await http()
      .post(`/teachers/${ids.ownTeacher}/availability-rules`)
      .set(as(ids.teacherUser, ids.tpe))
      .send({ weekday: 2, startMinute: 18 * 60, endMinute: 22 * 60, effectiveFrom: '2027-03-01' })
      .expect(201);
    expect(anyBranch.body).toMatchObject({
      teacherId: ids.ownTeacher,
      branchId: null,
      weekday: 2,
      effectiveFrom: '2027-03-01',
      effectiveTo: null,
    });

    const ntpOnly = await http()
      .post(`/teachers/${ids.ownTeacher}/availability-rules`)
      .set(as(ids.teacherUser, ids.ntp))
      .send({
        weekday: 3,
        startMinute: 9 * 60,
        endMinute: 12 * 60,
        effectiveFrom: '2027-03-01',
        effectiveTo: '2027-06-30',
        currentBranchOnly: true,
      })
      .expect(201);
    expect(ntpOnly.body.branchId).toBe(ids.ntp);
    ntpRuleId = ntpOnly.body.id;

    const list = await http()
      .get(`/teachers/${ids.ownTeacher}/availability-rules`)
      .set(as(ids.teacherUser, ids.tpe))
      .expect(200);
    expect(list.body).toHaveLength(2);
  });

  it('其他分校的行政不能修改或刪除只適用另一分校的時段（回 404）；老師本人與總部可以', async () => {
    const patch = await http()
      .patch(`/teachers/${ids.ownTeacher}/availability-rules/${ntpRuleId}`)
      .set(as(ids.staff, ids.tpe))
      .send({ currentBranchOnly: true })
      .expect(404);
    expect(patch.body.code).toBe('NOT_FOUND');
    await http()
      .patch(`/teachers/${ids.ownTeacher}/availability-rules/${ntpRuleId}`)
      .set(as(ids.staff, ids.tpe))
      .send({ currentBranchOnly: false })
      .expect(404);
    await http()
      .delete(`/teachers/${ids.ownTeacher}/availability-rules/${ntpRuleId}`)
      .set(as(ids.staff, ids.tpe))
      .expect(404);
    const stillThere = await prisma.teacherAvailability.findUnique({ where: { id: ntpRuleId } });
    expect(stillThere?.branchId).toBe(ids.ntp);

    // 老師本人不受分校限制（在台北分校操作也能改板橋的時段）
    await http()
      .patch(`/teachers/${ids.ownTeacher}/availability-rules/${ntpRuleId}`)
      .set(as(ids.teacherUser, ids.tpe))
      .send({ endMinute: 13 * 60 })
      .expect(200);
    // 總部可以改任何分校的時段
    const hq = await http()
      .patch(`/teachers/${ids.ownTeacher}/availability-rules/${ntpRuleId}`)
      .set(as(ids.hq, ids.tpe))
      .send({ endMinute: 12 * 60 })
      .expect(200);
    expect(hq.body).toMatchObject({ branchId: ids.ntp, endMinute: 12 * 60 });
  });

  it('body 不接受 branchId', async () => {
    const res = await http()
      .post(`/teachers/${ids.ownTeacher}/availability-rules`)
      .set(as(ids.teacherUser, ids.tpe))
      .send({
        weekday: 1,
        startMinute: 600,
        endMinute: 700,
        effectiveFrom: '2027-03-01',
        branchId: ids.ntp,
      })
      .expect(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
  });

  it('老師不能維護其他老師的時段；行政可以', async () => {
    const body = { weekday: 4, startMinute: 600, endMinute: 720, effectiveFrom: '2027-03-01' };
    const res = await http()
      .post(`/teachers/${ids.otherTeacher}/availability-rules`)
      .set(as(ids.teacherUser, ids.tpe))
      .send(body)
      .expect(403);
    expect(res.body.message).toBe('只能維護自己的可授課時段');
    await http()
      .get(`/teachers/${ids.otherTeacher}/availability`)
      .query({ from: '2027-03-01', to: '2027-03-07' })
      .set(as(ids.teacherUser, ids.tpe))
      .expect(403);
    await http()
      .post(`/teachers/${ids.otherTeacher}/availability-rules`)
      .set(as(ids.staff, ids.tpe))
      .send(body)
      .expect(201);
  });

  it('開始時刻不早於結束時刻 → 400', async () => {
    const res = await http()
      .post(`/teachers/${ids.ownTeacher}/availability-rules`)
      .set(as(ids.staff, ids.tpe))
      .send({ weekday: 1, startMinute: 700, endMinute: 700, effectiveFrom: '2027-03-01' })
      .expect(400);
    expect(res.body.message).toBe('開始時刻必須早於結束時刻');
  });

  it('修改與刪除每週時段', async () => {
    const created = await http()
      .post(`/teachers/${ids.ownTeacher}/availability-rules`)
      .set(as(ids.staff, ids.tpe))
      .send({ weekday: 6, startMinute: 600, endMinute: 720, effectiveFrom: '2027-03-01' })
      .expect(201);
    const patched = await http()
      .patch(`/teachers/${ids.ownTeacher}/availability-rules/${created.body.id}`)
      .set(as(ids.staff, ids.tpe))
      .send({ effectiveTo: '2027-02-01' })
      .expect(400);
    expect(patched.body.message).toBe('生效結束日不可早於生效開始日');
    const ok = await http()
      .patch(`/teachers/${ids.ownTeacher}/availability-rules/${created.body.id}`)
      .set(as(ids.staff, ids.tpe))
      .send({ endMinute: 780, currentBranchOnly: true })
      .expect(200);
    expect(ok.body).toMatchObject({ endMinute: 780, branchId: ids.tpe });

    // 不能透過別的老師的路徑改到這筆
    await http()
      .delete(`/teachers/${ids.otherTeacher}/availability-rules/${created.body.id}`)
      .set(as(ids.staff, ids.tpe))
      .expect(404);
    await http()
      .delete(`/teachers/${ids.ownTeacher}/availability-rules/${created.body.id}`)
      .set(as(ids.staff, ids.tpe))
      .expect(204);
  });

  it('例外與展開後的實際時段', async () => {
    // 2027-03-02（二）19:00–20:00 台北不可上課；2027-03-06（六）10:00–12:00 加開
    const unavailable = await http()
      .post(`/teachers/${ids.ownTeacher}/availability-exceptions`)
      .set(as(ids.teacherUser, ids.tpe))
      .send({
        kind: 'UNAVAILABLE',
        startsAt: '2027-03-02T11:00:00.000Z',
        endsAt: '2027-03-02T12:00:00.000Z',
        reason: '看診',
      })
      .expect(201);
    expect(unavailable.body).toMatchObject({ kind: 'UNAVAILABLE', reason: '看診' });
    await http()
      .post(`/teachers/${ids.ownTeacher}/availability-exceptions`)
      .set(as(ids.teacherUser, ids.tpe))
      .send({ kind: 'EXTRA', startsAt: '2027-03-06T02:00:00Z', endsAt: '2027-03-06T04:00:00Z' })
      .expect(201);

    const res = await http()
      .get(`/teachers/${ids.ownTeacher}/availability`)
      .query({ from: '2027-03-01', to: '2027-03-07' })
      .set(as(ids.staff, ids.tpe))
      .expect(200);
    expect(res.body).toEqual([
      { startsAt: '2027-03-02T10:00:00.000Z', endsAt: '2027-03-02T11:00:00.000Z', branchId: null },
      { startsAt: '2027-03-02T12:00:00.000Z', endsAt: '2027-03-02T14:00:00.000Z', branchId: null },
      {
        startsAt: '2027-03-03T01:00:00.000Z',
        endsAt: '2027-03-03T04:00:00.000Z',
        branchId: ids.ntp,
      },
      { startsAt: '2027-03-06T02:00:00.000Z', endsAt: '2027-03-06T04:00:00.000Z', branchId: null },
    ]);

    const exceptions = await http()
      .get(`/teachers/${ids.ownTeacher}/availability-exceptions`)
      .query({ from: '2027-03-03', to: '2027-03-31' })
      .set(as(ids.teacherUser, ids.tpe))
      .expect(200);
    expect(exceptions.body.map((e: { kind: string }) => e.kind)).toEqual(['EXTRA']);

    await http()
      .delete(`/teachers/${ids.ownTeacher}/availability-exceptions/${unavailable.body.id}`)
      .set(as(ids.teacherUser, ids.tpe))
      .expect(204);
  });

  it('例外的開始時間必須早於結束時間；查詢期間有上限', async () => {
    await http()
      .post(`/teachers/${ids.ownTeacher}/availability-exceptions`)
      .set(as(ids.staff, ids.tpe))
      .send({ kind: 'EXTRA', startsAt: '2027-03-06T04:00:00Z', endsAt: '2027-03-06T04:00:00Z' })
      .expect(400);
    const tooLong = await http()
      .get(`/teachers/${ids.ownTeacher}/availability`)
      .query({ from: '2027-01-01', to: '2027-12-31' })
      .set(as(ids.staff, ids.tpe))
      .expect(400);
    expect(tooLong.body.message).toBe('查詢期間最多 93 天');
    await http()
      .get(`/teachers/${ids.ownTeacher}/availability`)
      .query({ from: '2027-03-01' })
      .set(as(ids.staff, ids.tpe))
      .expect(400);
  });
});

describe('稽核日誌', () => {
  it('老師與可授課時段的寫入都記錄稽核日誌', async () => {
    const created = await http()
      .post('/teachers')
      .set(as(ids.staff, ids.tpe))
      .send({ name: `${tag} 稽核老師` })
      .expect(201);
    createdTeacherIds.push(created.body.id);
    await http()
      .patch(`/teachers/${created.body.id}`)
      .set(as(ids.staff, ids.tpe))
      .send({ phone: '02-1234-5678' })
      .expect(200);
    const rule = await http()
      .post(`/teachers/${created.body.id}/availability-rules`)
      .set(as(ids.staff, ids.tpe))
      .send({ weekday: 1, startMinute: 600, endMinute: 720, effectiveFrom: '2027-03-01' })
      .expect(201);
    await http()
      .patch(`/teachers/${created.body.id}/availability-rules/${rule.body.id}`)
      .set(as(ids.staff, ids.tpe))
      .send({ endMinute: 780 })
      .expect(200);
    await http()
      .delete(`/teachers/${created.body.id}/availability-rules/${rule.body.id}`)
      .set(as(ids.staff, ids.tpe))
      .expect(204);
    const ex = await http()
      .post(`/teachers/${created.body.id}/availability-exceptions`)
      .set(as(ids.staff, ids.tpe))
      .send({ kind: 'EXTRA', startsAt: '2027-03-06T02:00:00Z', endsAt: '2027-03-06T04:00:00Z' })
      .expect(201);
    await http()
      .delete(`/teachers/${created.body.id}/availability-exceptions/${ex.body.id}`)
      .set(as(ids.staff, ids.tpe))
      .expect(204);

    const logs = await prisma.auditLog.findMany({
      where: { entityId: { in: [created.body.id, rule.body.id, ex.body.id] } },
      orderBy: { id: 'asc' },
    });
    expect(logs.map((l) => `${l.entity}:${l.action}`)).toEqual([
      'teachers:create',
      'teachers:update',
      'teacher_availabilities:create',
      'teacher_availabilities:update',
      'teacher_availabilities:delete',
      'teacher_availability_exceptions:create',
      'teacher_availability_exceptions:delete',
    ]);
    expect(logs.every((l) => l.userId === ids.staff && l.branchId === ids.tpe)).toBe(true);
    expect(logs[1]).toMatchObject({
      before: expect.objectContaining({ phone: null }),
      after: expect.objectContaining({ phone: '02-1234-5678' }),
    });
  });
});
