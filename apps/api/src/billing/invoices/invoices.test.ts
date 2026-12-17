/**
 * 報名後自動開帳單、帳單查詢與作廢的端對端測試。
 * 報名走 A3 的 `POST /classes/:classId/enrollments`，帳單由 `enrollment.created` 訂閱者在同一個交易內開立。
 */
import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '@erp/db';
import { toTaipeiDateString } from '@erp/shared';
import { AppModule } from '../../app.module';
import { DEV_USER_HEADER } from '../../common/auth/authentication.service';
import { purgeBillingData } from '../testing';
import { addDays } from '../shared/dates';

process.env.DEV_AUTH = 'true';

const prisma = createPrismaClient();
const tag = `iv${Date.now()}`;
let app: INestApplication;
const ids = {} as Record<'tpe' | 'ntp' | 'staff' | 'teacher' | 'ntpStaff' | 'course', string>;
const students: string[] = [];

const as = (userId: string, branchId?: string) => {
  const h: Record<string, string> = { [DEV_USER_HEADER]: userId };
  if (branchId) h['x-branch-id'] = branchId;
  return h;
};
const http = () => request(app.getHttpServer());
const tpe = () => as(ids.staff, ids.tpe);
const ntp = () => as(ids.ntpStaff, ids.ntp);

let seq = 0;
async function newStudent() {
  seq += 1;
  const s = await prisma.student.create({ data: { code: `${tag}-S${seq}`, name: `學生${seq}` } });
  students.push(s.id);
  return s.id;
}

/** 開課中的班級（12 堂），預設方案：學費 10,000（按比例）＋教材費 800（不按比例）。 */
async function newClass(branchId = ids.tpe, opts: { feePlan?: boolean } = {}) {
  seq += 1;
  const k = await prisma.class.create({
    data: {
      branchId,
      courseId: ids.course,
      code: `K${seq}`,
      name: `班級${seq}`,
      termStart: new Date('2999-01-01T00:00:00Z'),
      termEnd: new Date('2999-06-30T00:00:00Z'),
      totalSessions: 12,
      capacity: 30,
      status: 'OPEN',
    },
  });
  if (opts.feePlan !== false) {
    await http()
      .post(`/classes/${k.id}/fee-plans`)
      .set(branchId === ids.tpe ? tpe() : ntp())
      .send({
        name: '一般',
        items: [
          { kind: 'TUITION', name: '學費', amount: 10000 },
          { kind: 'MATERIAL', name: '教材費', amount: 800 },
        ],
      })
      .expect(201);
  }
  return k.id;
}

const enroll = (classId: string, body: object, headers = tpe()) =>
  http().post(`/classes/${classId}/enrollments`).set(headers).send(body);

async function invoiceOf(enrollmentId: string) {
  const inv = await prisma.invoice.findFirstOrThrow({ where: { enrollmentId } });
  return (await http().get(`/invoices/${inv.id}`).set(tpe()).expect(200)).body;
}

beforeAll(async () => {
  const branch = (code: string) =>
    prisma.branch.create({ data: { code: `${tag}-${code}`, name: code, county: '臺北市' } });
  const user = (name: string) =>
    prisma.user.create({ data: { email: `${tag}-${name}@example.com`, name } });
  ids.tpe = (await branch('TPE')).id;
  ids.ntp = (await branch('NTP')).id;
  ids.staff = (await user('staff')).id;
  ids.teacher = (await user('teacher')).id;
  ids.ntpStaff = (await user('ntp-staff')).id;
  await prisma.userBranchRole.createMany({
    data: [
      { userId: ids.staff, branchId: ids.tpe, role: 'STAFF' },
      { userId: ids.teacher, branchId: ids.tpe, role: 'TEACHER' },
      { userId: ids.ntpStaff, branchId: ids.ntp, role: 'STAFF' },
    ],
  });
  ids.course = (
    await prisma.course.create({ data: { code: `${tag}-C`, name: 'c', subject: 's' } })
  ).id;

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app?.close();
  const branchIds = [ids.tpe, ids.ntp];
  await purgeBillingData(prisma, branchIds);
  await prisma.enrollment.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.class.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.course.deleteMany({ where: { id: ids.course } });
  await prisma.student.deleteMany({ where: { id: { in: students } } });
  const userIds = [ids.staff, ids.teacher, ids.ntpStaff];
  await prisma.auditLog.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.userBranchRole.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.branchSetting.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.branch.deleteMany({ where: { id: { in: branchIds } } });
  await prisma.$disconnect();
});

describe('報名後自動開帳單', () => {
  it('從第 1 堂開始：依預設方案收全額；totalAmount = 明細加總；繳費期限 = 開立日 + 7 天', async () => {
    const classId = await newClass();
    const studentId = await newStudent();
    const e = (await enroll(classId, { studentId, startSessionSeq: 1 }).expect(201)).body;

    const inv = await invoiceOf(e.id);
    expect(inv).toMatchObject({
      branchId: ids.tpe,
      studentId,
      enrollmentId: e.id,
      status: 'OPEN',
      totalAmount: 10800,
      dueAmount: 10800,
      paidAmount: 0,
      balanceAmount: 10800,
      student: { id: studentId },
    });
    expect(inv.number).toMatch(/^INV-\d{4}-\d{6}$/);
    expect(inv.lines.map((l: { amount: number }) => l.amount)).toEqual([10000, 800]);
    // 記錄依哪個收費方案開立
    const plan = await prisma.feePlan.findFirstOrThrow({ where: { classId, isDefault: true } });
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: inv.id } })).feePlanId).toBe(
      plan.id,
    );
    const issuedDate = toTaipeiDateString(new Date(inv.issuedAt));
    expect(inv.dueDate).toBe(addDays(issuedDate, 7));

    const audit = await prisma.auditLog.findFirst({
      where: { entity: 'invoices', entityId: inv.id, action: 'create' },
    });
    expect(audit).toMatchObject({ userId: ids.staff, branchId: ids.tpe });
  });

  it('繳費期限依分校設定的 invoiceDueDays', async () => {
    await prisma.branchSetting.upsert({
      where: { branchId: ids.ntp },
      create: { branchId: ids.ntp, invoiceDueDays: 14 },
      update: { invoiceDueDays: 14 },
    });
    const classId = await newClass(ids.ntp);
    const e = (
      await enroll(classId, { studentId: await newStudent(), startSessionSeq: 1 }, ntp()).expect(
        201,
      )
    ).body;
    const inv = await prisma.invoice.findFirstOrThrow({ where: { enrollmentId: e.id } });
    const issuedDate = toTaipeiDateString(inv.issuedAt);
    expect(inv.dueDate.toISOString().slice(0, 10)).toBe(addDays(issuedDate, 14));
  });

  it('插班：12 堂從第 5 堂起，學費 10,000 → 6,667；教材費收全額', async () => {
    const classId = await newClass();
    const e = (
      await enroll(classId, { studentId: await newStudent(), startSessionSeq: 5 }).expect(201)
    ).body;
    const inv = await invoiceOf(e.id);
    expect(inv.totalAmount).toBe(7467);
    expect(inv.lines).toEqual([
      expect.objectContaining({
        kind: 'TUITION',
        amount: 6667,
        description: '學費（插班：第 5 堂起，8/12 堂）',
      }),
      expect.objectContaining({ kind: 'MATERIAL', amount: 800, description: '教材費' }),
    ]);
  });

  it('班級沒有收費方案：拒絕報名（409），報名與帳單都不留下', async () => {
    const classId = await newClass(ids.tpe, { feePlan: false });
    const studentId = await newStudent();
    const res = await enroll(classId, { studentId, startSessionSeq: 1 }).expect(409);
    expect(res.body).toMatchObject({ code: 'CONFLICT' });
    expect(res.body.message).toContain('收費方案');
    expect(await prisma.enrollment.count({ where: { classId } })).toBe(0);
    expect(await prisma.invoice.count({ where: { studentId } })).toBe(0);
  });

  it('帳單編號依分校連號；兩個分校各自從 000001 起編', async () => {
    const tpeClass = await newClass();
    const ntpClass = await newClass(ids.ntp);
    const results = await Promise.all(
      Array.from({ length: 6 }, async () =>
        enroll(tpeClass, { studentId: await newStudent(), startSessionSeq: 1 }),
      ),
    );
    expect(results.every((r) => r.status === 201)).toBe(true);
    await enroll(ntpClass, { studentId: await newStudent(), startSessionSeq: 1 }, ntp()).expect(
      201,
    );

    const tpeNumbers = (
      await prisma.invoice.findMany({ where: { branchId: ids.tpe }, select: { number: true } })
    )
      .map((i) => Number(i.number.slice(-6)))
      .sort((a, b) => a - b);
    expect(tpeNumbers).toEqual(Array.from({ length: tpeNumbers.length }, (_, i) => i + 1));
    const ntpNumbers = await prisma.invoice.findMany({
      where: { branchId: ids.ntp },
      select: { number: true },
    });
    const ntpSeqs = ntpNumbers.map((i) => Number(i.number.slice(-6))).sort((a, b) => a - b);
    expect(ntpSeqs).toEqual(Array.from({ length: ntpSeqs.length }, (_, i) => i + 1));
  });
});

describe('查詢帳單', () => {
  it('依學生、狀態、開立日期篩選；只看目前分校', async () => {
    const classId = await newClass();
    const studentId = await newStudent();
    await enroll(classId, { studentId, startSessionSeq: 1 }).expect(201);

    const byStudent = await http().get('/invoices').query({ studentId }).set(tpe()).expect(200);
    expect(byStudent.body.total).toBe(1);
    expect(byStudent.body.items[0]).toMatchObject({ studentId, status: 'OPEN' });

    const today = toTaipeiDateString(new Date());
    const inRange = await http()
      .get('/invoices')
      .query({ studentId, issuedFrom: today, issuedTo: today, status: 'OPEN' })
      .set(tpe())
      .expect(200);
    expect(inRange.body.total).toBe(1);
    const future = await http()
      .get('/invoices')
      .query({ studentId, issuedFrom: addDays(today, 1) })
      .set(tpe())
      .expect(200);
    expect(future.body.total).toBe(0);
    const paid = await http()
      .get('/invoices')
      .query({ studentId, status: 'PAID' })
      .set(tpe())
      .expect(200);
    expect(paid.body.total).toBe(0);

    // 其他分校查不到
    const other = await http().get('/invoices').query({ studentId }).set(ntp()).expect(200);
    expect(other.body.total).toBe(0);
    await http().get(`/invoices/${byStudent.body.items[0].id}`).set(ntp()).expect(404);
  });

  it('老師不能查帳單；日期格式錯誤 400', async () => {
    await http().get('/invoices').set(as(ids.teacher, ids.tpe)).expect(403);
    await http().get('/invoices').query({ issuedFrom: '2027/01/01' }).set(tpe()).expect(400);
  });
});

describe('作廢帳單', () => {
  it('需填原因；作廢後狀態 VOID、餘額 0，不能重複作廢', async () => {
    const classId = await newClass();
    const e = (
      await enroll(classId, { studentId: await newStudent(), startSessionSeq: 1 }).expect(201)
    ).body;
    const inv = await invoiceOf(e.id);

    await http().post(`/invoices/${inv.id}/void`).set(tpe()).send({}).expect(400);
    await http().post(`/invoices/${inv.id}/void`).set(tpe()).send({ reason: '' }).expect(400);
    const res = await http()
      .post(`/invoices/${inv.id}/void`)
      .set(tpe())
      .send({ reason: '資料輸入錯誤' })
      .expect(200);
    expect(res.body).toMatchObject({
      status: 'VOID',
      voidReason: '資料輸入錯誤',
      balanceAmount: 0,
    });

    const again = await http()
      .post(`/invoices/${inv.id}/void`)
      .set(tpe())
      .send({ reason: '再一次' })
      .expect(409);
    expect(again.body.message).toContain('已作廢');

    const audit = await prisma.auditLog.findFirst({
      where: { entity: 'invoices', entityId: inv.id, action: 'void' },
    });
    expect(audit?.after).toMatchObject({ status: 'VOID', voidReason: '資料輸入錯誤' });
  });

  it('已有收款的帳單不可作廢', async () => {
    const classId = await newClass();
    const e = (
      await enroll(classId, { studentId: await newStudent(), startSessionSeq: 1 }).expect(201)
    ).body;
    const inv = await invoiceOf(e.id);
    // 收款 API 在 #14；這裡直接寫入一筆收款與沖帳
    const payment = await prisma.payment.create({
      data: {
        branchId: ids.tpe,
        studentId: inv.studentId,
        method: 'CASH',
        amount: 1000,
        businessDate: new Date('2999-01-02T00:00:00Z'),
        receivedById: ids.staff,
      },
    });
    await prisma.paymentAllocation.create({
      data: { paymentId: payment.id, invoiceId: inv.id, amount: 1000 },
    });

    const res = await http()
      .post(`/invoices/${inv.id}/void`)
      .set(tpe())
      .send({ reason: 'x' })
      .expect(409);
    expect(res.body.message).toContain('已有收款');
  });

  it('其他分校不能作廢', async () => {
    const classId = await newClass();
    const e = (
      await enroll(classId, { studentId: await newStudent(), startSessionSeq: 1 }).expect(201)
    ).body;
    const inv = await invoiceOf(e.id);
    await http().post(`/invoices/${inv.id}/void`).set(ntp()).send({ reason: 'x' }).expect(404);
  });
});
