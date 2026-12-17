/**
 * 收據開立、連號、作廢與 PDF 的端對端測試。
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
import { extractPdfText } from '../../common/pdf/pdf-text.testutil';

process.env.DEV_AUTH = 'true';

const prisma = createPrismaClient();
const tag = `rc${Date.now()}`;
let app: INestApplication;
const ids = {} as Record<'tpe' | 'ntp' | 'staff' | 'manager' | 'ntpStaff' | 'ntpManager', string>;
const codes = { tpe: `${tag}-TPE`, ntp: `${tag}-NTP` };
const students: string[] = [];
const year = Number(toTaipeiDateString(new Date()).slice(0, 4));

const as = (userId: string, branchId?: string) => {
  const h: Record<string, string> = { [DEV_USER_HEADER]: userId };
  if (branchId) h['x-branch-id'] = branchId;
  return h;
};
const http = () => request(app.getHttpServer());
const tpe = () => as(ids.staff, ids.tpe);
const manager = () => as(ids.manager, ids.tpe);
const ntp = () => as(ids.ntpStaff, ids.ntp);

let seq = 0;
async function newInvoice(amount: number, branchId = ids.tpe) {
  const n = ++seq;
  const s = await prisma.student.create({ data: { code: `${tag}-S${n}`, name: `王小明${n}` } });
  students.push(s.id);
  return prisma.invoice.create({
    data: {
      branchId,
      studentId: s.id,
      number: `T-${tag}-${n}`,
      dueDate: new Date('2999-01-08T00:00:00Z'),
      totalAmount: amount,
      createdById: ids.staff,
      lines: {
        create: [
          {
            kind: 'TUITION',
            description: '學費（插班：第 5 堂起，8/12 堂）',
            amount: amount - 800,
          },
          { kind: 'MATERIAL', description: '教材費', amount: 800 },
        ],
      },
    },
  });
}

async function payFull(invoiceId: string, amount: number, headers = tpe()) {
  const res = await http()
    .post('/payments')
    .set(headers)
    .send({ method: 'CASH', amount, allocations: [{ invoiceId, amount }] });
  expect(res.status).toBe(201);
  return res.body;
}

beforeAll(async () => {
  const branch = (code: string) =>
    prisma.branch.create({
      data: {
        code,
        name: `快樂補習班 ${code}`,
        county: '臺北市',
        address: '臺北市中正區',
        phone: '02-1234-5678',
      },
    });
  const user = (name: string) =>
    prisma.user.create({ data: { email: `${tag}-${name}@example.com`, name } });
  ids.tpe = (await branch(codes.tpe)).id;
  ids.ntp = (await branch(codes.ntp)).id;
  ids.staff = (await user('staff')).id;
  ids.manager = (await user('manager')).id;
  ids.ntpStaff = (await user('ntp-staff')).id;
  ids.ntpManager = (await user('ntp-manager')).id;
  await prisma.userBranchRole.createMany({
    data: [
      { userId: ids.staff, branchId: ids.tpe, role: 'STAFF' },
      { userId: ids.manager, branchId: ids.tpe, role: 'BRANCH_MANAGER' },
      { userId: ids.ntpStaff, branchId: ids.ntp, role: 'STAFF' },
      { userId: ids.ntpManager, branchId: ids.ntp, role: 'BRANCH_MANAGER' },
    ],
  });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app?.close();
  const branchIds = [ids.tpe, ids.ntp];
  await purgeBillingData(prisma, branchIds);
  await prisma.student.deleteMany({ where: { id: { in: students } } });
  const userIds = [ids.staff, ids.manager, ids.ntpStaff, ids.ntpManager];
  await prisma.auditLog.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.userBranchRole.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.branch.deleteMany({ where: { id: { in: branchIds } } });
  await prisma.$disconnect();
});

describe('開立收據', () => {
  it('收款成功即開立收據，編號為 <分校代碼>-<年度>-<6 位流水號>', async () => {
    const inv = await newInvoice(10000);
    const p = await payFull(inv.id, 10000);
    expect(p.receipt).toMatchObject({ voidedAt: null });
    expect(p.receipt.number).toMatch(new RegExp(`^${codes.tpe}-${year}-\\d{6}$`));

    const r = await http().get(`/receipts/${p.receipt.id}`).set(tpe()).expect(200);
    expect(r.body).toMatchObject({
      paymentId: p.id,
      studentId: inv.studentId,
      amount: 10000,
      method: 'CASH',
      year,
    });
    const audit = await prisma.auditLog.findFirst({
      where: { entity: 'receipts', entityId: p.receipt.id, action: 'create' },
    });
    expect(audit).toMatchObject({ userId: ids.staff, branchId: ids.tpe });
  });

  it('同分校同時 20 筆收款：收據編號連續、不重複；另一分校各自從 000001 起編', async () => {
    const invoices = await Promise.all(Array.from({ length: 20 }, () => newInvoice(1000)));
    const before = await prisma.receipt.count({ where: { branchId: ids.tpe } });
    const results = await Promise.all(
      invoices.map((inv) =>
        http()
          .post('/payments')
          .set(tpe())
          .send({
            method: 'CASH',
            amount: 1000,
            allocations: [{ invoiceId: inv.id, amount: 1000 }],
          }),
      ),
    );
    expect(results.map((r) => r.status)).toEqual(Array(20).fill(201));

    const seqs = (
      await prisma.receipt.findMany({
        where: { branchId: ids.tpe },
        select: { seq: true, number: true },
      })
    )
      .map((r) => {
        expect(r.number).toBe(`${codes.tpe}-${year}-${String(r.seq).padStart(6, '0')}`);
        return r.seq;
      })
      .sort((a, b) => a - b);
    expect(seqs).toHaveLength(before + 20);
    expect(seqs).toEqual(Array.from({ length: seqs.length }, (_, i) => i + 1));

    const ntpInv = await newInvoice(1000, ids.ntp);
    const p = await payFull(ntpInv.id, 1000, ntp());
    expect(p.receipt.number).toBe(`${codes.ntp}-${year}-000001`);
  });

  it('收款失敗時不占用收據編號', async () => {
    const inv = await newInvoice(1000);
    const { nextSeq } = await prisma.receiptSequence.findUniqueOrThrow({
      where: { branchId_year: { branchId: ids.tpe, year } },
    });
    await http()
      .post('/payments')
      .set(tpe())
      .send({ method: 'CASH', amount: 2000, allocations: [{ invoiceId: inv.id, amount: 2000 }] })
      .expect(422);
    const p = await payFull(inv.id, 1000);
    expect(p.receipt.number).toBe(`${codes.tpe}-${year}-${String(nextSeq).padStart(6, '0')}`);
  });
});

describe('作廢', () => {
  it('需填原因、只有主任可以作廢、不能重複作廢；作廢後編號不重用', async () => {
    const inv = await newInvoice(3000);
    const p = await payFull(inv.id, 1000);
    const url = `/receipts/${p.receipt.id}/void`;

    await http().post(url).set(tpe()).send({ reason: '列印錯誤' }).expect(403);
    await http().post(url).set(manager()).send({}).expect(400);
    const res = await http().post(url).set(manager()).send({ reason: '列印錯誤' }).expect(200);
    expect(res.body).toMatchObject({ voidReason: '列印錯誤' });
    expect(res.body.voidedAt).not.toBeNull();
    const again = await http().post(url).set(manager()).send({ reason: '再一次' }).expect(409);
    expect(again.body.message).toContain('已作廢');

    // 收款本身不受影響
    const invoice = await http().get(`/invoices/${inv.id}`).set(tpe()).expect(200);
    expect(invoice.body.paidAmount).toBe(1000);

    const next = await payFull(inv.id, 1000);
    expect(next.receipt.number).not.toBe(p.receipt.number);
    expect(next.receipt.number > p.receipt.number).toBe(true);

    const audit = await prisma.auditLog.findFirst({
      where: { entity: 'receipts', entityId: p.receipt.id, action: 'void' },
    });
    expect(audit).toMatchObject({ userId: ids.manager });
  });

  it('沖正收款時原收據自動作廢；沖正本身不開收據', async () => {
    const inv = await newInvoice(2000);
    const p = await payFull(inv.id, 2000);
    const reversal = await http()
      .post(`/payments/${p.id}/reverse`)
      .set(tpe())
      .send({ reason: '重複收款' })
      .expect(201);
    expect(reversal.body.receipt).toBeNull();

    const r = await http().get(`/receipts/${p.receipt.id}`).set(tpe()).expect(200);
    expect(r.body.voidReason).toBe('收款沖正：重複收款');
    expect(r.body.voidedAt).not.toBeNull();
  });

  it('沖正已手動作廢收據的收款不會出錯', async () => {
    const inv = await newInvoice(2000);
    const p = await payFull(inv.id, 2000);
    await http()
      .post(`/receipts/${p.receipt.id}/void`)
      .set(manager())
      .send({ reason: '列印錯誤' })
      .expect(200);
    await http().post(`/payments/${p.id}/reverse`).set(tpe()).send({ reason: 'x' }).expect(201);
    const r = await http().get(`/receipts/${p.receipt.id}`).set(tpe()).expect(200);
    expect(r.body.voidReason).toBe('列印錯誤');
  });
});

describe('補開', () => {
  const reissue = (paymentId: string, headers = manager()) =>
    http().post(`/payments/${paymentId}/reissue-receipt`).set(headers);
  const voidReceipt = (id: string, reason = '列印錯誤') =>
    http().post(`/receipts/${id}/void`).set(manager()).send({ reason }).expect(200);

  it('作廢後補開新編號的收據，舊收據維持作廢；收款顯示有效收據與歷史', async () => {
    const inv = await newInvoice(3000);
    const p = await payFull(inv.id, 3000);
    await voidReceipt(p.receipt.id);

    const res = await reissue(p.id).expect(201);
    expect(res.body).toMatchObject({ paymentId: p.id, voidedAt: null, amount: 3000 });
    expect(res.body.number).toMatch(new RegExp(`^${codes.tpe}-${year}-\\d{6}$`));
    expect(res.body.number > p.receipt.number).toBe(true);

    const old = await http().get(`/receipts/${p.receipt.id}`).set(tpe()).expect(200);
    expect(old.body).toMatchObject({ voidReason: '列印錯誤' });

    const payment = await http().get(`/payments/${p.id}`).set(tpe()).expect(200);
    expect(payment.body.receipt.id).toBe(res.body.id);
    expect(payment.body.receipts.map((r: { id: string }) => r.id)).toEqual([
      p.receipt.id,
      res.body.id,
    ]);

    const audit = await prisma.auditLog.findFirst({
      where: { entity: 'receipts', entityId: res.body.id, action: 'reissue' },
    });
    expect(audit).toMatchObject({ userId: ids.manager, branchId: ids.tpe });
    expect(audit?.after).toMatchObject({ previousReceiptIds: [p.receipt.id] });

    // 補開的收據也可以再作廢、再補開
    await voidReceipt(res.body.id, '又印錯');
    await reissue(p.id).expect(201);
  });

  it('收據仍有效時不能補開；只有主任可以補開', async () => {
    const inv = await newInvoice(1000);
    const p = await payFull(inv.id, 1000);
    const res = await reissue(p.id).expect(409);
    expect(res.body.message).toContain('仍有效');
    await voidReceipt(p.receipt.id);
    await reissue(p.id, tpe()).expect(403);
  });

  it('已沖正的收款與沖正紀錄都不能補開', async () => {
    const inv = await newInvoice(1000);
    const p = await payFull(inv.id, 1000);
    const reversal = await http()
      .post(`/payments/${p.id}/reverse`)
      .set(tpe())
      .send({ reason: '重複收款' })
      .expect(201);
    expect((await reissue(p.id).expect(409)).body.message).toContain('已經沖正');
    expect((await reissue(reversal.body.id).expect(409)).body.message).toContain('沖正紀錄');
  });

  it('同時補開只成功一次，不占用多餘的編號', async () => {
    const inv = await newInvoice(1000);
    const p = await payFull(inv.id, 1000);
    await voidReceipt(p.receipt.id);
    const results = await Promise.all([reissue(p.id), reissue(p.id), reissue(p.id)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(await prisma.receipt.count({ where: { paymentId: p.id, voidedAt: null } })).toBe(1);

    // 下一張收據緊接在補開的收據之後
    const next = await payFull((await newInvoice(500)).id, 500);
    const reissued = results.find((r) => r.status === 201)!.body;
    expect(next.receipt.number).toBe(
      `${codes.tpe}-${year}-${String(reissued.seq + 1).padStart(6, '0')}`,
    );
  });

  it('其他分校找不到這筆收款', async () => {
    const inv = await newInvoice(1000);
    const p = await payFull(inv.id, 1000);
    await voidReceipt(p.receipt.id);
    await reissue(p.id, as(ids.ntpManager, ids.ntp)).expect(404);
  });
});

describe('查詢與 PDF', () => {
  it('列表依編號新到舊，可篩選作廢狀態與學生', async () => {
    const inv = await newInvoice(5000);
    const p1 = await payFull(inv.id, 1000);
    const p2 = await payFull(inv.id, 1000);
    await http()
      .post(`/receipts/${p1.receipt.id}/void`)
      .set(manager())
      .send({ reason: 'x' })
      .expect(200);

    const all = await http()
      .get('/receipts')
      .query({ studentId: inv.studentId })
      .set(tpe())
      .expect(200);
    expect(all.body.items.map((r: { id: string }) => r.id)).toEqual([p2.receipt.id, p1.receipt.id]);
    const voided = await http()
      .get('/receipts')
      .query({ studentId: inv.studentId, voided: 'true' })
      .set(tpe())
      .expect(200);
    expect(voided.body.items.map((r: { id: string }) => r.id)).toEqual([p1.receipt.id]);
    const byNumber = await http()
      .get('/receipts')
      .query({ q: p2.receipt.number })
      .set(tpe())
      .expect(200);
    expect(byNumber.body.total).toBe(1);
  });

  it('GET /receipts/:id/pdf 回傳 PDF，內容含補習班名稱、學生、項目與金額大寫', async () => {
    const inv = await newInvoice(12345);
    const p = await payFull(inv.id, 12345);
    const res = await http()
      .get(`/receipts/${p.receipt.id}/pdf`)
      .set(tpe())
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toContain(`${p.receipt.number}.pdf`);
    const pdf = res.body as Buffer;
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.toString('latin1')).toContain('/FontFile2');

    const text = extractPdfText(pdf).join('\n');
    expect(text).toContain(`快樂補習班 ${codes.tpe}`);
    expect(text).toContain(p.receipt.number);
    expect(text).toContain('王小明');
    expect(text).toContain('教材費');
    expect(text).toContain('壹萬貳仟參佰肆拾伍元整');
  });

  it('其他分校看不到、印不到、也不能作廢', async () => {
    const inv = await newInvoice(1000);
    const p = await payFull(inv.id, 1000);
    await http().get(`/receipts/${p.receipt.id}`).set(ntp()).expect(404);
    await http().get(`/receipts/${p.receipt.id}/pdf`).set(ntp()).expect(404);
    await http()
      .post(`/receipts/${p.receipt.id}/void`)
      .set(as(ids.manager, ids.ntp))
      .send({ reason: 'x' })
      .expect(403);
  });
});
