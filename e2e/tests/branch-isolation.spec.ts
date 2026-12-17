/**
 * 分校隔離：橫跨分校、班級、教室、學生、報名、稽核各模組，確認 A 分校的人員
 * 看不到也改不到 B 分校的資料。學生基本資料全公司共用，報名紀錄則屬於分校。
 */
import { ErrorCode } from '@erp/shared';
import { type ApiAs, expect, test } from '../src/fixtures';
import type { Factory } from '../src/factory';

/** 兩個分校各有行政、主任、班級、教室；同一位學生在 B 分校報名。 */
async function twoBranches(factory: Factory, apiAs: ApiAs) {
  const [a, b] = await Promise.all([factory.branch(), factory.branch()]);
  const [staffA, staffB, managerA, managerB] = await Promise.all([
    factory.staff(a.id),
    factory.staff(b.id),
    factory.staff(a.id, 'BRANCH_MANAGER'),
    factory.staff(b.id, 'BRANCH_MANAGER'),
  ]);
  const [classA, classB, roomA, roomB, student] = await Promise.all([
    factory.class({ branchId: a.id }),
    factory.class({ branchId: b.id }),
    factory.classroom(a.id),
    factory.classroom(b.id),
    factory.student(),
  ]);
  const asB = await apiAs(staffB.id, b.id);
  const res = await asB.post(`/classes/${classB.id}/enrollments`, {
    data: { studentId: student.id },
  });
  expect(res.status()).toBe(201);
  const enrollmentB = (await res.json()) as { id: string };

  return {
    a,
    b,
    staffA,
    managerA,
    managerB,
    classA,
    classB,
    roomA,
    roomB,
    student,
    enrollmentB,
    asA: await apiAs(staffA.id, a.id),
    asB,
  };
}

const ids = async (res: { json(): Promise<unknown> }) =>
  ((await res.json()) as { items: { id: string }[] }).items.map((x) => x.id);

test('列表只回傳自己分校的班級與教室', async ({ factory, apiAs }) => {
  const t = await twoBranches(factory, apiAs);

  const classes = await t.asA.get('/classes', { params: { pageSize: 100 } });
  expect(classes.status()).toBe(200);
  expect(await ids(classes)).toEqual([t.classA.id]);

  const rooms = await t.asA.get('/classrooms', { params: { pageSize: 100 } });
  expect(rooms.status()).toBe(200);
  expect(await ids(rooms)).toEqual([t.roomA.id]);
});

test('以 A 分校身分存取 B 分校的資料 → 404，且資料不被修改', async ({ factory, apiAs, prisma }) => {
  const t = await twoBranches(factory, apiAs);
  const other = await factory.student();

  const attempts = [
    t.asA.get(`/classes/${t.classB.id}`),
    t.asA.patch(`/classes/${t.classB.id}`, { data: { name: '被改掉了' } }),
    t.asA.post(`/classes/${t.classB.id}/close`),
    t.asA.get(`/classrooms/${t.roomB.id}`),
    t.asA.patch(`/classrooms/${t.roomB.id}`, { data: { capacity: 1 } }),
    t.asA.get(`/classes/${t.classB.id}/enrollments`),
    t.asA.post(`/classes/${t.classB.id}/enrollments`, { data: { studentId: other.id } }),
    t.asA.get(`/enrollments/${t.enrollmentB.id}`),
    t.asA.post(`/enrollments/${t.enrollmentB.id}/withdraw`, { data: {} }),
  ];
  for (const res of await Promise.all(attempts)) {
    expect(res.status(), res.url()).toBe(404);
    expect((await res.json()).code).toBe(ErrorCode.NOT_FOUND);
  }

  const klass = await prisma.class.findUniqueOrThrow({ where: { id: t.classB.id } });
  expect(klass).toMatchObject({ name: t.classB.name, status: t.classB.status });
  const room = await prisma.classroom.findUniqueOrThrow({ where: { id: t.roomB.id } });
  expect(room.capacity).toBe(t.roomB.capacity);
  expect(await prisma.enrollment.count({ where: { studentId: other.id } })).toBe(0);
  const enrollment = await prisma.enrollment.findUniqueOrThrow({
    where: { id: t.enrollmentB.id },
  });
  expect(enrollment.status).toBe('ACTIVE');
});

test('帶沒有權限的分校標頭 → 403', async ({ factory, apiAs }) => {
  const t = await twoBranches(factory, apiAs);
  const asAwithB = await apiAs(t.staffA.id, t.b.id);

  const attempts = [
    asAwithB.get('/branches/current'),
    asAwithB.get('/classes'),
    asAwithB.get(`/classes/${t.classB.id}`),
    asAwithB.get('/classrooms'),
    asAwithB.get(`/classes/${t.classB.id}/enrollments`),
    asAwithB.get(`/enrollments/${t.enrollmentB.id}`),
    asAwithB.post(`/enrollments/${t.enrollmentB.id}/withdraw`, { data: {} }),
    asAwithB.get(`/students/${t.student.id}/enrollments`),
    asAwithB.post('/classrooms', { data: { name: '偷建的教室', capacity: 10 } }),
  ];
  for (const res of await Promise.all(attempts)) {
    expect(res.status(), res.url()).toBe(403);
    expect((await res.json()).code).toBe(ErrorCode.FORBIDDEN);
  }
});

test('學生資料共用，但報名紀錄只看得到自己分校的', async ({ factory, apiAs }) => {
  const t = await twoBranches(factory, apiAs);

  const student = await t.asA.get(`/students/${t.student.id}`);
  expect(student.status()).toBe(200);
  expect(await student.json()).toMatchObject({ id: t.student.id, code: t.student.code });

  expect(await ids(await t.asA.get(`/students/${t.student.id}/enrollments`))).toEqual([]);

  // 同一位學生也在 A 分校報名：兩邊各自只看到自己的
  const res = await t.asA.post(`/classes/${t.classA.id}/enrollments`, {
    data: { studentId: t.student.id },
  });
  expect(res.status()).toBe(201);
  const enrollmentA = (await res.json()) as { id: string };

  expect(await ids(await t.asA.get(`/students/${t.student.id}/enrollments`))).toEqual([
    enrollmentA.id,
  ]);
  expect(await ids(await t.asB.get(`/students/${t.student.id}/enrollments`))).toEqual([
    t.enrollmentB.id,
  ]);
});

test('稽核日誌只看得到自己分校的紀錄；總部可跨分校查詢', async ({ factory, apiAs }) => {
  const t = await twoBranches(factory, apiAs);
  const query = { entity: 'enrollments', entityId: t.enrollmentB.id };

  const asManagerA = await apiAs(t.managerA.id, t.a.id);
  const fromA = await asManagerA.get('/audit-logs', { params: query });
  expect(fromA.status()).toBe(200);
  expect(await ids(fromA)).toEqual([]);

  const asManagerB = await apiAs(t.managerB.id, t.b.id);
  const fromB = await asManagerB.get('/audit-logs', { params: query });
  expect(fromB.status()).toBe(200);
  expect(((await fromB.json()) as { items: unknown[] }).items).toEqual([
    expect.objectContaining({ action: 'create', branchId: t.b.id }),
  ]);

  // 行政人員不能查稽核日誌；分校主任不能用總部的跨分校查詢
  expect((await t.asA.get('/audit-logs')).status()).toBe(403);
  expect((await asManagerA.get('/audit-logs/all', { params: query })).status()).toBe(403);

  const hq = await factory.hqAdmin();
  const all = await (await apiAs(hq.id)).get('/audit-logs/all', { params: query });
  expect(all.status()).toBe(200);
  expect(((await all.json()) as { items: unknown[] }).items).toHaveLength(1);
});

test('總部管理者切換分校標頭後只看到該分校的資料', async ({ factory, apiAs }) => {
  const t = await twoBranches(factory, apiAs);
  const hq = await factory.hqAdmin();

  const inB = await apiAs(hq.id, t.b.id);
  expect(await ids(await inB.get('/classes', { params: { pageSize: 100 } }))).toEqual([
    t.classB.id,
  ]);
  expect((await inB.get(`/classes/${t.classA.id}`)).status()).toBe(404);

  const inA = await apiAs(hq.id, t.a.id);
  expect(await ids(await inA.get('/classes', { params: { pageSize: 100 } }))).toEqual([
    t.classA.id,
  ]);
});
