/**
 * 收款、沖帳、沖正的端對端測試。
 * 帳單直接以 Prisma 建立（開帳單的流程在 invoices.test.ts 測試）。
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
import { addDays } from '../shared/dates';
import { purgeBillingData } from '../testing';

process.env.DEV_AUTH = 'true';

const prisma = createPrismaClient();
const tag = `pm${Date.now()}`;
let app: INestApplication;
const ids = {} as Record<'tpe' | 'ntp' | 'staff' | 'teacher' | 'ntpStaff' | 'guardian', string>;
const students: string[] = [];

const as = (userId: string, branchId?: string) => {
  const h: Record<string, string> = { [DEV_USER_HEADER]: userId };
  if (branchId) h['x-branch-id'] = branchId;
  return h;
};
const http = () => request(app.getHttpServer());
const tpe = () => as(ids.staff, ids.tpe);
const ntp = () => as(ids.ntpStaff, ids.ntp);
const today = () => toTaipeiDateString(new Date());

let seq = 0;
async function newStudent() {
  seq += 1;
  const s = await prisma.student.create({ data: { code: `${tag}-S${seq}`, name: `學生${seq}` } });
  students.push(s.id);
  return s.id;
}

/** 建立一張帳單（單一明細）。 */
async function newInvoice(amount: number, opts: { studentId?: string; branchId?: string } = {}) {
  const n = ++seq; // await 之後再讀 seq 會被並行的呼叫改掉，先記下來
  const studentId = opts.studentId ?? (await newStudent());
  const inv = await prisma.invoice.create({
    data: {
      branchId: opts.branchId ?? ids.tpe,
      studentId,
      number: `T-${tag}-${n}`,
      dueDate: new Date('2999-01-08T00:00:00Z'),
      totalAmount: amount,
      createdById: ids.staff,
      lines: { create: [{ kind: 'TUITION', description: '學費', amount }] },
    },
  });
  return inv;
}

const pay = (body: object, headers = tpe()) => http().post('/payments').set(headers).send(body);
const invoice = async (id: string) =>
  (await http().get(`/invoices/${id}`).set(tpe()).expect(200)).body;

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
  ids.guardian = (
    await prisma.guardian.create({ data: { name: `${tag}-家長`, phone: '0900000000' } })
  ).id;

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app?.close();
  const branchIds = [ids.tpe, ids.ntp];
  await purgeBillingData(prisma, branchIds);
  await prisma.student.deleteMany({ where: { id: { in: students } } });
  await prisma.guardian.deleteMany({ where: { id: ids.guardian } });
  const userIds = [ids.staff, ids.teacher, ids.ntpStaff];
  await prisma.auditLog.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.userBranchRole.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.branch.deleteMany({ where: { id: { in: branchIds } } });
  await prisma.$disconnect();
});

describe('收款與沖帳', () => {
  it('一筆款沖兩張帳單（兄弟姊妹合併繳費）', async () => {
    const a = await newInvoice(6000);
    const b = await newInvoice(4000);
    const res = await pay({
      method: 'CASH',
      amount: 10000,
      guardianId: ids.guardian,
      allocations: [
        { invoiceId: a.id, amount: 6000 },
        { invoiceId: b.id, amount: 4000 },
      ],
    }).expect(201);
    expect(res.body).toMatchObject({
      branchId: ids.tpe,
      method: 'CASH',
      amount: 10000,
      businessDate: today(),
      receivedById: ids.staff,
      guardianId: ids.guardian,
      studentId: null, // 兩張帳單屬於不同學生
      unallocatedAmount: 0,
      reversalOfId: null,
    });
    expect(res.body.allocations).toHaveLength(2);
    expect((await invoice(a.id)).status).toBe('PAID');
    expect(await invoice(b.id)).toMatchObject({
      status: 'PAID',
      paidAmount: 4000,
      balanceAmount: 0,
    });

    const audit = await prisma.auditLog.findFirst({
      where: { entity: 'payments', entityId: res.body.id, action: 'create' },
    });
    expect(audit).toMatchObject({ userId: ids.staff, branchId: ids.tpe });
  });

  it('部分付款兩次付清：OPEN → PARTIALLY_PAID → PAID；學生自動帶入', async () => {
    const inv = await newInvoice(10000);
    expect((await invoice(inv.id)).status).toBe('OPEN');

    const first = await pay({
      method: 'BANK_TRANSFER',
      amount: 3000,
      allocations: [{ invoiceId: inv.id, amount: 3000 }],
    }).expect(201);
    expect(first.body.studentId).toBe(inv.studentId);
    expect(await invoice(inv.id)).toMatchObject({
      status: 'PARTIALLY_PAID',
      paidAmount: 3000,
      balanceAmount: 7000,
    });

    await pay({
      method: 'CARD',
      amount: 7000,
      allocations: [{ invoiceId: inv.id, amount: 7000 }],
    }).expect(201);
    expect(await invoice(inv.id)).toMatchObject({ status: 'PAID', balanceAmount: 0 });
  });

  it('沖帳後剩餘的金額為預收款；沒有沖帳時需指定學生或家長', async () => {
    const inv = await newInvoice(5000);
    const res = await pay({
      method: 'CASH',
      amount: 8000,
      allocations: [{ invoiceId: inv.id, amount: 5000 }],
    }).expect(201);
    expect(res.body.unallocatedAmount).toBe(3000);

    const studentId = await newStudent();
    const prepaid = await pay({ method: 'CASH', amount: 2000, studentId, allocations: [] }).expect(
      201,
    );
    expect(prepaid.body).toMatchObject({ studentId, unallocatedAmount: 2000 });

    await pay({ method: 'CASH', amount: 2000, allocations: [] }).expect(422);
  });

  it('沖帳合計不可超過收款金額；單張不可超過未付餘額', async () => {
    const a = await newInvoice(5000);
    const b = await newInvoice(5000);
    const over = await pay({
      method: 'CASH',
      amount: 6000,
      allocations: [
        { invoiceId: a.id, amount: 3000 },
        { invoiceId: b.id, amount: 3001 },
      ],
    }).expect(422);
    expect(over.body.message).toContain('超過收款金額');

    await pay({
      method: 'CASH',
      amount: 2000,
      allocations: [{ invoiceId: a.id, amount: 2000 }],
    }).expect(201);
    const beyond = await pay({
      method: 'CASH',
      amount: 3001,
      allocations: [{ invoiceId: a.id, amount: 3001 }],
    }).expect(422);
    expect(beyond.body).toMatchObject({
      code: 'CONSTRAINT_VIOLATION',
      details: { balanceAmount: 3000 },
    });
    // 失敗的收款不留下任何紀錄
    expect(
      await prisma.payment.count({ where: { allocations: { some: { invoiceId: b.id } } } }),
    ).toBe(0);
  });

  it('驗證：金額為正整數、同一張帳單不可重複、作廢的帳單不能沖帳', async () => {
    const inv = await newInvoice(5000);
    await pay({ method: 'CASH', amount: 0, allocations: [] }).expect(400);
    await pay({ method: 'CASH', amount: 100.5, allocations: [] }).expect(400);
    await pay({
      method: 'CASH',
      amount: 100,
      allocations: [{ invoiceId: inv.id, amount: -100 }],
    }).expect(400);
    await pay({
      method: 'CASH',
      amount: 200,
      allocations: [
        { invoiceId: inv.id, amount: 100 },
        { invoiceId: inv.id, amount: 100 },
      ],
    }).expect(400);

    await http().post(`/invoices/${inv.id}/void`).set(tpe()).send({ reason: 'x' }).expect(200);
    const res = await pay({
      method: 'CASH',
      amount: 100,
      allocations: [{ invoiceId: inv.id, amount: 100 }],
    }).expect(409);
    expect(res.body.message).toContain('已作廢');
  });

  it('營業日：不可晚於今天；已日結的營業日不可收款（409 DAY_CLOSED）', async () => {
    const inv = await newInvoice(5000);
    const body = { method: 'CASH', amount: 100, allocations: [{ invoiceId: inv.id, amount: 100 }] };
    await pay({ ...body, businessDate: addDays(today(), 1) }).expect(422);

    const closedDay = addDays(today(), -3);
    await prisma.dailyClose.create({
      data: {
        branchId: ids.tpe,
        businessDate: new Date(`${closedDay}T00:00:00Z`),
        closedById: ids.staff,
        totals: {},
      },
    });
    const res = await pay({ ...body, businessDate: closedDay }).expect(409);
    expect(res.body.code).toBe('DAY_CLOSED');
    expect((await invoice(inv.id)).status).toBe('OPEN');

    await pay({ ...body, businessDate: addDays(today(), -2) }).expect(201);
  });

  it('同一張帳單同時收兩筆全額，只有一筆成功', async () => {
    const inv = await newInvoice(5000);
    const body = {
      method: 'CASH',
      amount: 5000,
      allocations: [{ invoiceId: inv.id, amount: 5000 }],
    };
    const results = await Promise.all([pay(body), pay(body), pay(body)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 422, 422]);
    expect(await invoice(inv.id)).toMatchObject({ status: 'PAID', paidAmount: 5000 });
  });
});

describe('沖正', () => {
  it('建立負數收款，reversalOfId 指向原收款，帳單狀態回復', async () => {
    const a = await newInvoice(6000);
    const b = await newInvoice(4000);
    await pay({
      method: 'CASH',
      amount: 1000,
      allocations: [{ invoiceId: a.id, amount: 1000 }],
    }).expect(201);
    const original = (
      await pay({
        method: 'CASH',
        amount: 9000,
        guardianId: ids.guardian,
        allocations: [
          { invoiceId: a.id, amount: 5000 },
          { invoiceId: b.id, amount: 4000 },
        ],
      }).expect(201)
    ).body;
    expect((await invoice(a.id)).status).toBe('PAID');

    await http().post(`/payments/${original.id}/reverse`).set(tpe()).send({}).expect(400);
    const res = await http()
      .post(`/payments/${original.id}/reverse`)
      .set(tpe())
      .send({ reason: '金額輸入錯誤' })
      .expect(201);
    expect(res.body).toMatchObject({
      amount: -9000,
      method: 'CASH',
      reversalOfId: original.id,
      note: '金額輸入錯誤',
      guardianId: ids.guardian,
      unallocatedAmount: 0,
    });
    const amounts = res.body.allocations.map((x: { amount: number }) => x.amount);
    expect(amounts.sort((x: number, y: number) => x - y)).toEqual([-5000, -4000]);

    expect(await invoice(a.id)).toMatchObject({ status: 'PARTIALLY_PAID', paidAmount: 1000 });
    expect(await invoice(b.id)).toMatchObject({ status: 'OPEN', paidAmount: 0 });

    const after = await http().get(`/payments/${original.id}`).set(tpe()).expect(200);
    expect(after.body.reversedById).toBe(res.body.id);
    // 原收款本身沒有被修改
    expect(after.body.amount).toBe(9000);

    const audit = await prisma.auditLog.findFirst({
      where: { entity: 'payments', entityId: original.id, action: 'reverse' },
    });
    expect(audit?.after).toMatchObject({ reversalId: res.body.id, reason: '金額輸入錯誤' });
  });

  it('不能重複沖正、不能沖正沖正紀錄；同時沖正只有一筆成功', async () => {
    const inv = await newInvoice(3000);
    const p = (
      await pay({
        method: 'CASH',
        amount: 3000,
        allocations: [{ invoiceId: inv.id, amount: 3000 }],
      }).expect(201)
    ).body;
    const reverse = (id: string) =>
      http().post(`/payments/${id}/reverse`).set(tpe()).send({ reason: '重複收款' });

    const results = await Promise.all([reverse(p.id), reverse(p.id)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const reversal = results.find((r) => r.status === 201)!.body;

    const again = await reverse(p.id).expect(409);
    expect(again.body.message).toContain('沖正過');
    const ofReversal = await reverse(reversal.id).expect(409);
    expect(ofReversal.body.message).toContain('沖正紀錄');
    expect((await invoice(inv.id)).status).toBe('OPEN');

    // 沖正後帳單可以作廢
    await http().post(`/invoices/${inv.id}/void`).set(tpe()).send({ reason: '重開' }).expect(200);
  });

  it('預收款（沒有沖帳）也可以沖正', async () => {
    const studentId = await newStudent();
    const p = (await pay({ method: 'CASH', amount: 500, studentId, allocations: [] }).expect(201))
      .body;
    const res = await http()
      .post(`/payments/${p.id}/reverse`)
      .set(tpe())
      .send({ reason: '退回' })
      .expect(201);
    expect(res.body).toMatchObject({ amount: -500, unallocatedAmount: -500, studentId });
  });
});

describe('查詢與分校範圍', () => {
  it('依學生、帳單、付款方式、營業日篩選', async () => {
    const inv = await newInvoice(5000);
    await pay({
      method: 'CARD',
      amount: 1000,
      allocations: [{ invoiceId: inv.id, amount: 1000 }],
    }).expect(201);
    await pay({
      method: 'CASH',
      amount: 1000,
      businessDate: addDays(today(), -1),
      allocations: [{ invoiceId: inv.id, amount: 1000 }],
    }).expect(201);

    const q = (query: object) => http().get('/payments').query(query).set(tpe()).expect(200);
    expect((await q({ invoiceId: inv.id })).body.total).toBe(2);
    expect((await q({ studentId: inv.studentId })).body.total).toBe(2);
    expect((await q({ invoiceId: inv.id, method: 'CARD' })).body.total).toBe(1);
    const y = addDays(today(), -1);
    const byDay = await q({ invoiceId: inv.id, businessDateFrom: y, businessDateTo: y });
    expect(byDay.body.items.map((p: { method: string }) => p.method)).toEqual(['CASH']);
  });

  it('其他分校的帳單不能沖帳、看不到也不能沖正這個分校的收款；老師不能收款', async () => {
    const inv = await newInvoice(5000);
    const p = (
      await pay({
        method: 'CASH',
        amount: 1000,
        allocations: [{ invoiceId: inv.id, amount: 1000 }],
      }).expect(201)
    ).body;

    await pay(
      { method: 'CASH', amount: 1000, allocations: [{ invoiceId: inv.id, amount: 1000 }] },
      ntp(),
    ).expect(404);
    await http().get(`/payments/${p.id}`).set(ntp()).expect(404);
    await http().post(`/payments/${p.id}/reverse`).set(ntp()).send({ reason: 'x' }).expect(404);
    const list = await http().get('/payments').query({ invoiceId: inv.id }).set(ntp()).expect(200);
    expect(list.body.total).toBe(0);

    await pay(
      { method: 'CASH', amount: 1000, allocations: [{ invoiceId: inv.id, amount: 1000 }] },
      as(ids.teacher, ids.tpe),
    ).expect(403);
  });
});
