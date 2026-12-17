/**
 * 收費方案 API 的端對端測試。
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

process.env.DEV_AUTH = 'true';

const prisma = createPrismaClient();
const tag = `fp${Date.now()}`;
let app: INestApplication;
const ids = {} as Record<
  'tpe' | 'ntp' | 'staff' | 'manager' | 'teacher' | 'ntpStaff' | 'course' | 'student',
  string
>;

const as = (userId: string, branchId?: string) => {
  const h: Record<string, string> = { [DEV_USER_HEADER]: userId };
  if (branchId) h['x-branch-id'] = branchId;
  return h;
};
const http = () => request(app.getHttpServer());
const tpe = () => as(ids.staff, ids.tpe);

let classSeq = 0;
async function newClass(branchId = ids.tpe, status: 'PLANNED' | 'OPEN' | 'CLOSED' = 'OPEN') {
  classSeq += 1;
  const k = await prisma.class.create({
    data: {
      branchId,
      courseId: ids.course,
      code: `K${classSeq}`,
      name: `班級 ${classSeq}`,
      termStart: new Date('2999-01-01T00:00:00Z'),
      termEnd: new Date('2999-06-30T00:00:00Z'),
      totalSessions: 12,
      capacity: 30,
      status,
    },
  });
  return k.id;
}

const tuition = { kind: 'TUITION', name: '學費', amount: 12000 };
const material = { kind: 'MATERIAL', name: '教材費', amount: 1500 };

const createPlan = (classId: string, body: object, headers = tpe()) =>
  http().post(`/classes/${classId}/fee-plans`).set(headers).send(body);

/** 直接建立一張使用指定方案的帳單（不含明細），模擬方案已被帳單使用。 */
async function invoiceFor(classId: string, feePlanId: string) {
  const enrollment = await prisma.enrollment.create({
    data: { studentId: ids.student, classId, branchId: ids.tpe },
  });
  await prisma.invoice.create({
    data: {
      branchId: ids.tpe,
      studentId: ids.student,
      enrollmentId: enrollment.id,
      feePlanId,
      number: `${tag}-${feePlanId}`,
      dueDate: new Date('2999-01-08T00:00:00Z'),
      totalAmount: 0,
      createdById: ids.staff,
    },
  });
}

beforeAll(async () => {
  const branch = (code: string) =>
    prisma.branch.create({ data: { code: `${tag}-${code}`, name: code, county: '臺北市' } });
  const user = (name: string) =>
    prisma.user.create({ data: { email: `${tag}-${name}@example.com`, name } });
  ids.tpe = (await branch('TPE')).id;
  ids.ntp = (await branch('NTP')).id;
  ids.staff = (await user('staff')).id;
  ids.manager = (await user('manager')).id;
  ids.teacher = (await user('teacher')).id;
  ids.ntpStaff = (await user('ntp-staff')).id;
  await prisma.userBranchRole.createMany({
    data: [
      { userId: ids.staff, branchId: ids.tpe, role: 'STAFF' },
      { userId: ids.manager, branchId: ids.tpe, role: 'BRANCH_MANAGER' },
      { userId: ids.teacher, branchId: ids.tpe, role: 'TEACHER' },
      { userId: ids.ntpStaff, branchId: ids.ntp, role: 'STAFF' },
    ],
  });
  ids.course = (
    await prisma.course.create({ data: { code: `${tag}-C`, name: 'c', subject: 's' } })
  ).id;
  ids.student = (await prisma.student.create({ data: { code: `${tag}-S`, name: '小明' } })).id;

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app?.close();
  const branchIds = [ids.tpe, ids.ntp];
  await prisma.invoice.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.enrollment.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.feePlanItem.deleteMany({
    where: { feePlan: { class: { branchId: { in: branchIds } } } },
  });
  await prisma.feePlan.deleteMany({ where: { class: { branchId: { in: branchIds } } } });
  await prisma.class.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.course.deleteMany({ where: { id: ids.course } });
  await prisma.student.deleteMany({ where: { id: ids.student } });
  const userIds = [ids.staff, ids.manager, ids.teacher, ids.ntpStaff];
  await prisma.auditLog.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.userBranchRole.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.branch.deleteMany({ where: { id: { in: branchIds } } });
  await prisma.$disconnect();
});

describe('建立與查詢', () => {
  it('第一個方案一律為預設；未指定 prorate 時學費按比例、其他收全額', async () => {
    const classId = await newClass();
    const res = await createPlan(classId, { name: '一般', items: [tuition, material] }).expect(201);
    expect(res.body).toMatchObject({
      classId,
      name: '一般',
      isDefault: true,
      totalAmount: 13500,
      locked: false,
    });
    expect(res.body.items).toEqual([
      expect.objectContaining({ kind: 'TUITION', amount: 12000, prorate: true }),
      expect.objectContaining({ kind: 'MATERIAL', amount: 1500, prorate: false }),
    ]);

    const audit = await prisma.auditLog.findFirst({
      where: { entity: 'fee_plans', entityId: res.body.id, action: 'create' },
    });
    expect(audit).toMatchObject({ userId: ids.staff, branchId: ids.tpe });
  });

  it('可明確設定 prorate（例如教材費也按比例）', async () => {
    const classId = await newClass();
    const res = await createPlan(classId, {
      name: '全按比例',
      items: [
        tuition,
        { ...material, prorate: true },
        { ...tuition, name: '學費二', prorate: false },
      ],
    }).expect(201);
    const byName = Object.fromEntries(
      res.body.items.map((i: { name: string; prorate: boolean }) => [i.name, i.prorate]),
    );
    expect(byName).toEqual({ 學費: true, 學費二: false, 教材費: true });
  });

  it('新增 isDefault 的方案會取代原預設；列表預設排第一', async () => {
    const classId = await newClass();
    const first = (await createPlan(classId, { name: '一般', items: [tuition] }).expect(201)).body;
    const second = (await createPlan(classId, { name: '非預設', items: [tuition] }).expect(201))
      .body;
    expect(second.isDefault).toBe(false);
    const early = (
      await createPlan(classId, {
        name: '早鳥',
        isDefault: true,
        items: [{ ...tuition, amount: 10000 }],
      }).expect(201)
    ).body;
    expect(early.isDefault).toBe(true);

    const list = await http().get(`/classes/${classId}/fee-plans`).set(tpe()).expect(200);
    expect(list.body.map((p: { id: string }) => p.id)).toEqual([early.id, first.id, second.id]);
    expect(list.body.filter((p: { isDefault: boolean }) => p.isDefault)).toHaveLength(1);
  });

  it('同時新增多個方案，仍只有一個預設', async () => {
    const classId = await newClass();
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) => createPlan(classId, { name: `P${i}`, items: [tuition] })),
    );
    expect(results.every((r) => r.status === 201)).toBe(true);
    const defaults = await prisma.feePlan.count({ where: { classId, isDefault: true } });
    expect(defaults).toBe(1);
  });

  it('驗證：至少一個項目、金額為非負整數、種類合法', async () => {
    const classId = await newClass();
    await createPlan(classId, { name: '空', items: [] }).expect(400);
    await createPlan(classId, { name: '負', items: [{ ...tuition, amount: -1 }] }).expect(400);
    await createPlan(classId, { name: '小數', items: [{ ...tuition, amount: 100.5 }] }).expect(400);
    await createPlan(classId, { name: '種類', items: [{ ...tuition, kind: 'DISCOUNT' }] }).expect(
      400,
    );
  });

  it('班級不存在或已結業', async () => {
    await createPlan('00000000-0000-7000-8000-000000000000', {
      name: 'x',
      items: [tuition],
    }).expect(404);
    const closed = await newClass(ids.tpe, 'CLOSED');
    const res = await createPlan(closed, { name: 'x', items: [tuition] }).expect(409);
    expect(res.body.code).toBe('CONFLICT');
  });
});

describe('修改、設為預設、刪除', () => {
  it('改名稱與整批替換項目', async () => {
    const classId = await newClass();
    const plan = (await createPlan(classId, { name: '一般', items: [tuition] }).expect(201)).body;
    const res = await http()
      .patch(`/fee-plans/${plan.id}`)
      .set(tpe())
      .send({ name: '一般（改）', items: [{ ...tuition, amount: 11000 }, material] })
      .expect(200);
    expect(res.body).toMatchObject({ name: '一般（改）', totalAmount: 12500, isDefault: true });
    expect(await prisma.feePlanItem.count({ where: { feePlanId: plan.id } })).toBe(2);
  });

  it('設為預設會取消原預設', async () => {
    const classId = await newClass();
    const a = (await createPlan(classId, { name: 'A', items: [tuition] }).expect(201)).body;
    const b = (await createPlan(classId, { name: 'B', items: [tuition] }).expect(201)).body;
    const res = await http().post(`/fee-plans/${b.id}/set-default`).set(tpe()).expect(200);
    expect(res.body.isDefault).toBe(true);
    expect((await prisma.feePlan.findUnique({ where: { id: a.id } }))?.isDefault).toBe(false);
    // 重複設定不出錯
    await http().post(`/fee-plans/${b.id}/set-default`).set(tpe()).expect(200);
  });

  it('預設方案不能刪除；非預設可刪除', async () => {
    const classId = await newClass();
    const a = (await createPlan(classId, { name: 'A', items: [tuition] }).expect(201)).body;
    const b = (await createPlan(classId, { name: 'B', items: [tuition] }).expect(201)).body;
    const res = await http().delete(`/fee-plans/${a.id}`).set(tpe()).expect(409);
    expect(res.body.message).toContain('預設方案');
    await http().delete(`/fee-plans/${b.id}`).set(tpe()).expect(204);
    expect(await prisma.feePlan.findUnique({ where: { id: b.id } })).toBeNull();
    expect(await prisma.feePlanItem.count({ where: { feePlanId: b.id } })).toBe(0);
  });

  it('已有帳單使用的方案：不可刪除、不可修改項目，但可改名稱、設預設；同班其他方案不受影響', async () => {
    const classId = await newClass();
    const a = (await createPlan(classId, { name: 'A', items: [tuition] }).expect(201)).body;
    const b = (await createPlan(classId, { name: 'B', items: [tuition] }).expect(201)).body;
    const c = (await createPlan(classId, { name: 'C', items: [tuition] }).expect(201)).body;
    await invoiceFor(classId, b.id);

    const list = await http().get(`/classes/${classId}/fee-plans`).set(tpe()).expect(200);
    const locked = Object.fromEntries(
      list.body.map((p: { name: string; locked: boolean }) => [p.name, p.locked]),
    );
    expect(locked).toEqual({ A: false, B: true, C: false });
    expect((await http().get(`/fee-plans/${b.id}`).set(tpe()).expect(200)).body.locked).toBe(true);

    const edit = await http()
      .patch(`/fee-plans/${b.id}`)
      .set(tpe())
      .send({ items: [{ ...tuition, amount: 1 }] })
      .expect(409);
    expect(edit.body.message).toContain('已被帳單使用');
    const del = await http().delete(`/fee-plans/${b.id}`).set(tpe()).expect(409);
    expect(del.body.message).toContain('已被帳單使用');

    await http().patch(`/fee-plans/${b.id}`).set(tpe()).send({ name: 'B2' }).expect(200);
    await http().post(`/fee-plans/${b.id}/set-default`).set(tpe()).expect(200);

    // 未被使用的方案照常可以修改與刪除
    await http()
      .patch(`/fee-plans/${a.id}`)
      .set(tpe())
      .send({ items: [{ ...tuition, amount: 9000 }] })
      .expect(200);
    await http().delete(`/fee-plans/${c.id}`).set(tpe()).expect(204);
  });
});

describe('權限與分校範圍', () => {
  it('主任可管理；老師不行', async () => {
    const classId = await newClass();
    await createPlan(classId, { name: 'M', items: [tuition] }, as(ids.manager, ids.tpe)).expect(
      201,
    );
    await createPlan(classId, { name: 'T', items: [tuition] }, as(ids.teacher, ids.tpe)).expect(
      403,
    );
    await http().get(`/classes/${classId}/fee-plans`).set(as(ids.teacher, ids.tpe)).expect(403);
  });

  it('其他分校看不到、也改不到這個分校的方案', async () => {
    const classId = await newClass();
    const plan = (await createPlan(classId, { name: 'A', items: [tuition] }).expect(201)).body;
    const ntp = as(ids.ntpStaff, ids.ntp);

    await http().get(`/classes/${classId}/fee-plans`).set(ntp).expect(404);
    await createPlan(classId, { name: 'X', items: [tuition] }, ntp).expect(404);
    await http().get(`/fee-plans/${plan.id}`).set(ntp).expect(404);
    await http().patch(`/fee-plans/${plan.id}`).set(ntp).send({ name: 'X' }).expect(404);
    await http().post(`/fee-plans/${plan.id}/set-default`).set(ntp).expect(404);
    await http().delete(`/fee-plans/${plan.id}`).set(ntp).expect(404);

    // 帶自己沒有權限的分校標頭 → 403（由共用守衛處理）
    await http().get(`/fee-plans/${plan.id}`).set(as(ids.ntpStaff, ids.tpe)).expect(403);
  });
});
