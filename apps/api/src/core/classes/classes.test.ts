/**
 * 課程、教室、班級 API 的端對端測試。
 * 測試資料使用隨機代碼建立，測試結束時刪除。
 */
import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '@erp/db';
import { AppModule } from '../../app.module';
import { DEV_USER_HEADER } from '../../common/auth/authentication.service';
import { ClassesService } from '../classes.service';

process.env.DEV_AUTH = 'true';

const prisma = createPrismaClient();
const tag = `c${Date.now()}`;
let app: INestApplication;
const ids = {} as Record<'tpe' | 'ntp' | 'hq' | 'manager' | 'staff' | 'teacher', string>;
const created = { courses: [] as string[], students: [] as string[] };

const as = (userId: string, branchId?: string) => {
  const h: Record<string, string> = { [DEV_USER_HEADER]: userId };
  if (branchId) h['x-branch-id'] = branchId;
  return h;
};
const http = () => request(app.getHttpServer());

beforeAll(async () => {
  const branch = (code: string) =>
    prisma.branch.create({ data: { code: `${tag}-${code}`, name: code, county: '臺北市' } });
  const user = (name: string) =>
    prisma.user.create({ data: { email: `${tag}-${name}@example.com`, name } });
  ids.tpe = (await branch('TPE')).id;
  ids.ntp = (await branch('NTP')).id;
  ids.hq = (await user('hq')).id;
  ids.manager = (await user('manager')).id;
  ids.staff = (await user('staff')).id;
  ids.teacher = (await user('teacher')).id;
  await prisma.userBranchRole.createMany({
    data: [
      { userId: ids.hq, branchId: null, role: 'HQ_ADMIN' },
      { userId: ids.manager, branchId: ids.tpe, role: 'BRANCH_MANAGER' },
      { userId: ids.staff, branchId: ids.tpe, role: 'STAFF' },
      { userId: ids.teacher, branchId: ids.tpe, role: 'TEACHER' },
    ],
  });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app?.close();
  const branchIds = [ids.tpe, ids.ntp];
  await prisma.enrollment.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.student.deleteMany({ where: { id: { in: created.students } } });
  await prisma.class.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.classroom.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.course.deleteMany({ where: { id: { in: created.courses } } });
  const userIds = [ids.hq, ids.manager, ids.staff, ids.teacher];
  await prisma.auditLog.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.userBranchRole.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.branch.deleteMany({ where: { id: { in: branchIds } } });
  await prisma.$disconnect();
});

async function createCourse(code: string, extra: Record<string, unknown> = {}) {
  const res = await http()
    .post('/courses')
    .set(as(ids.hq))
    .send({ code: `${tag}-${code}`, name: code, subject: '數學', ...extra })
    .expect(201);
  created.courses.push(res.body.id);
  return res.body as { id: string; code: string };
}

describe('課程（總部）', () => {
  let courseId: string;

  it('總部可新增課程（含預設鐘點費），並寫入稽核日誌', async () => {
    const course = await createCourse('MATH', { gradeLevel: '國一', defaultHourlyRate: 600 });
    courseId = course.id;
    const res = await http().get(`/courses/${courseId}`).set(as(ids.staff)).expect(200);
    expect(res.body).toMatchObject({ defaultHourlyRate: 600, gradeLevel: '國一', active: true });
    const log = await prisma.auditLog.findFirst({
      where: { entity: 'courses', entityId: courseId, action: 'create' },
    });
    expect(log?.userId).toBe(ids.hq);
  });

  it('分校人員只能查詢，不能新增或修改', async () => {
    await http()
      .post('/courses')
      .set(as(ids.manager))
      .send({ code: `${tag}-X`, name: 'x', subject: 'x' })
      .expect(403);
    await http().patch(`/courses/${courseId}`).set(as(ids.manager)).send({ name: 'x' }).expect(403);
    const res = await http().get(`/courses?q=${tag}`).set(as(ids.teacher)).expect(200);
    expect(res.body.total).toBe(1);
  });

  it('代碼重複 → 409 DUPLICATE', async () => {
    const res = await http()
      .post('/courses')
      .set(as(ids.hq))
      .send({ code: `${tag}-MATH`, name: 'dup', subject: '數學' })
      .expect(409);
    expect(res.body.code).toBe('DUPLICATE');
  });

  it('鐘點費必須是整數元', async () => {
    await http()
      .post('/courses')
      .set(as(ids.hq))
      .send({ code: `${tag}-F`, name: 'f', subject: 'f', defaultHourlyRate: 600.5 })
      .expect(400);
  });

  it('修改與停用；停用的課程預設不列出', async () => {
    await http()
      .patch(`/courses/${courseId}`)
      .set(as(ids.hq))
      .send({ defaultHourlyRate: 650 })
      .expect(200);
    const other = await createCourse('OLD');
    const res = await http().delete(`/courses/${other.id}`).set(as(ids.hq)).expect(200);
    expect(res.body.active).toBe(false);
    const list = await http().get(`/courses?q=${tag}`).set(as(ids.hq)).expect(200);
    expect(list.body.items.map((c: { id: string }) => c.id)).toEqual([courseId]);
    const all = await http().get(`/courses?q=${tag}&active=false`).set(as(ids.hq)).expect(200);
    expect(all.body.total).toBe(2);
  });
});

describe('教室（分校）', () => {
  let roomId: string;

  it('行政可新增教室，只看得到自己分校的教室', async () => {
    const res = await http()
      .post('/classrooms')
      .set(as(ids.staff, ids.tpe))
      .send({ name: 'A101', capacity: 20 })
      .expect(201);
    roomId = res.body.id;
    expect(res.body.branchId).toBe(ids.tpe);
    await http()
      .post('/classrooms')
      .set(as(ids.hq, ids.ntp))
      .send({ name: 'B201', capacity: 10 })
      .expect(201);
    const list = await http().get('/classrooms').set(as(ids.teacher, ids.tpe)).expect(200);
    expect(list.body.items.map((r: { name: string }) => r.name)).toEqual(['A101']);
  });

  it('不能讀取或修改其他分校的教室', async () => {
    await http().get(`/classrooms/${roomId}`).set(as(ids.hq, ids.ntp)).expect(404);
    await http()
      .patch(`/classrooms/${roomId}`)
      .set(as(ids.hq, ids.ntp))
      .send({ capacity: 1 })
      .expect(404);
  });

  it('老師不能新增教室', async () => {
    await http()
      .post('/classrooms')
      .set(as(ids.teacher, ids.tpe))
      .send({ name: 'T1', capacity: 5 })
      .expect(403);
  });

  it('同分校教室名稱重複 → 409', async () => {
    await http()
      .post('/classrooms')
      .set(as(ids.staff, ids.tpe))
      .send({ name: 'A101', capacity: 5 })
      .expect(409);
  });

  it('修改與停用', async () => {
    const res = await http()
      .patch(`/classrooms/${roomId}`)
      .set(as(ids.staff, ids.tpe))
      .send({ capacity: 25 })
      .expect(200);
    expect(res.body.capacity).toBe(25);
    await http().delete(`/classrooms/${roomId}`).set(as(ids.staff, ids.tpe)).expect(200);
    const list = await http().get('/classrooms').set(as(ids.staff, ids.tpe)).expect(200);
    expect(list.body.total).toBe(0);
  });
});

describe('班級（分校）', () => {
  let courseId: string;
  let classId: string;
  const base = () => ({
    courseId,
    code: `${tag}-G7A`,
    name: '國一數學 A 班',
    termStart: '2027-02-16',
    termEnd: '2027-05-11',
    totalSessions: 12,
    capacity: 2,
  });

  beforeAll(async () => {
    courseId = (await createCourse('CLS')).id;
  });

  it('新增班級：預設 PLANNED，日期為台北日期字串', async () => {
    const res = await http().post('/classes').set(as(ids.staff, ids.tpe)).send(base()).expect(201);
    classId = res.body.id;
    expect(res.body).toMatchObject({
      branchId: ids.tpe,
      status: 'PLANNED',
      termStart: '2027-02-16',
      termEnd: '2027-05-11',
      activeEnrollmentCount: 0,
      course: { id: courseId },
    });
  });

  it('結業日早於開班日 → 422', async () => {
    const res = await http()
      .post('/classes')
      .set(as(ids.staff, ids.tpe))
      .send({ ...base(), code: `${tag}-BAD`, termEnd: '2027-01-01' })
      .expect(422);
    expect(res.body.code).toBe('CONSTRAINT_VIOLATION');
  });

  it('停用的課程不能開班', async () => {
    const old = await createCourse('OFF', { name: 'off' });
    await http().delete(`/courses/${old.id}`).set(as(ids.hq)).expect(200);
    await http()
      .post('/classes')
      .set(as(ids.staff, ids.tpe))
      .send({ ...base(), code: `${tag}-OFF`, courseId: old.id })
      .expect(422);
  });

  it('其他分校看不到這個班級', async () => {
    await http().get(`/classes/${classId}`).set(as(ids.hq, ids.ntp)).expect(404);
    const list = await http().get('/classes').set(as(ids.hq, ids.ntp)).expect(200);
    expect(list.body.total).toBe(0);
  });

  it('老師可查詢但不能新增', async () => {
    await http().get(`/classes/${classId}`).set(as(ids.teacher, ids.tpe)).expect(200);
    await http()
      .post('/classes')
      .set(as(ids.teacher, ids.tpe))
      .send({ ...base(), code: `${tag}-T` })
      .expect(403);
  });

  it('狀態流轉 PLANNED → OPEN → CLOSED，不可跳過或倒退', async () => {
    await http().post(`/classes/${classId}/close`).set(as(ids.staff, ids.tpe)).expect(409);
    const opened = await http()
      .post(`/classes/${classId}/open`)
      .set(as(ids.staff, ids.tpe))
      .expect(200);
    expect(opened.body.status).toBe('OPEN');
    await http().post(`/classes/${classId}/open`).set(as(ids.staff, ids.tpe)).expect(409);
  });

  it('已有報名時：不能改總堂數，人數上限不能低於在讀人數', async () => {
    const student = await prisma.student.create({
      data: { code: `${tag}-S1`, name: '測試學生' },
    });
    created.students.push(student.id);
    await prisma.enrollment.create({
      data: { studentId: student.id, classId, branchId: ids.tpe },
    });
    const patch = (body: object) =>
      http().patch(`/classes/${classId}`).set(as(ids.staff, ids.tpe)).send(body);
    await patch({ totalSessions: 10 }).expect(409);
    await patch({ capacity: 0 }).expect(400);
    await patch({ capacity: 1 }).expect(200);
    const res = await http().get(`/classes/${classId}`).set(as(ids.staff, ids.tpe)).expect(200);
    expect(res.body.activeEnrollmentCount).toBe(1);
    await http().delete(`/classes/${classId}`).set(as(ids.staff, ids.tpe)).expect(409);
  });

  it('ClassesService.assertEnrollable：開課中可報名，結業後不可', async () => {
    const svc = app.get(ClassesService);
    await expect(svc.assertEnrollable(ids.tpe, classId)).resolves.toMatchObject({ id: classId });
    await expect(svc.assertEnrollable(ids.ntp, classId)).rejects.toMatchObject({ status: 404 });

    await http().post(`/classes/${classId}/close`).set(as(ids.staff, ids.tpe)).expect(200);
    await expect(svc.assertEnrollable(ids.tpe, classId)).rejects.toMatchObject({ status: 409 });
  });

  it('結業後不能修改', async () => {
    await http()
      .patch(`/classes/${classId}`)
      .set(as(ids.staff, ids.tpe))
      .send({ name: 'x' })
      .expect(409);
  });

  it('狀態變更寫入稽核日誌', async () => {
    const logs = await prisma.auditLog.findMany({
      where: { entity: 'classes', entityId: classId },
      orderBy: { id: 'asc' },
    });
    expect(logs.map((l) => l.action)).toEqual(['create', 'open', 'update', 'close']);
    expect(logs.every((l) => l.branchId === ids.tpe)).toBe(true);
  });

  it('可刪除尚未開班、沒有報名的班級', async () => {
    const res = await http()
      .post('/classes')
      .set(as(ids.manager, ids.tpe))
      .send({ ...base(), code: `${tag}-DEL` })
      .expect(201);
    await http().delete(`/classes/${res.body.id}`).set(as(ids.manager, ids.tpe)).expect(204);
    await http().get(`/classes/${res.body.id}`).set(as(ids.manager, ids.tpe)).expect(404);
  });

  it('列表可依狀態篩選', async () => {
    const res = await http().get('/classes?status=CLOSED').set(as(ids.staff, ids.tpe)).expect(200);
    expect(res.body.items.map((c: { id: string }) => c.id)).toEqual([classId]);
    await http().get('/classes?status=NOPE').set(as(ids.staff, ids.tpe)).expect(400);
  });
});
