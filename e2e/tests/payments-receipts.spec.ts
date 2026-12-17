/**
 * 收款、沖正與收據（A1 帳務）跨模組情境：帳單由報名（A3）自動開立，
 * 再透過 API 收款、沖正，驗證帳單狀態、收據連號與分校隔離。
 */
import type { APIRequestContext } from '@playwright/test';
import { ErrorCode } from '@erp/shared';
import { taipeiToday } from '../src/dates';
import type { Factory } from '../src/factory';
import { type ApiAs, expect, test } from '../src/fixtures';

interface Invoice {
  id: string;
  status: string;
  totalAmount: number;
  paidAmount: number;
  balanceAmount: number;
}
interface Receipt {
  id: string;
  number: string;
  voidedAt: string | null;
  voidReason: string | null;
}
interface Payment {
  id: string;
  amount: number;
  reversalOfId: string | null;
  reversedById: string | null;
  /** 目前有效的收據 */
  receipt: Receipt | null;
  /** 全部收據（含作廢） */
  receipts: Receipt[];
}

const receiptNumber = (branchCode: string, seq: number) =>
  `${branchCode}-${taipeiToday().slice(0, 4)}-${String(seq).padStart(6, '0')}`;

/** 建立分校、行政，並替 `count` 位學生各報名一次，回傳自動開立的帳單。 */
async function setup(
  factory: Factory,
  apiAs: ApiAs,
  count = 1,
  fees = { tuition: 10000, material: 0 },
) {
  const branch = await factory.branch();
  const staff = await factory.staff(branch.id);
  const klass = await factory.class({ branchId: branch.id, capacity: count, fees });
  const api = await apiAs(staff.id, branch.id);
  const invoices: Invoice[] = [];
  for (let i = 0; i < count; i++) {
    const student = await factory.student();
    const res = await api.post(`/classes/${klass.id}/enrollments`, {
      data: { studentId: student.id },
    });
    expect(res.status(), await res.text()).toBe(201);
    const list = await api.get('/invoices', { params: { studentId: student.id } });
    invoices.push(((await list.json()) as { items: Invoice[] }).items[0]!);
  }
  return { branch, staff, api, invoices };
}

const pay = (api: APIRequestContext, invoiceId: string, amount: number) =>
  api.post('/payments', {
    data: { method: 'CASH', amount, allocations: [{ invoiceId, amount }] },
  });

const getInvoice = async (api: APIRequestContext, id: string) =>
  (await (await api.get(`/invoices/${id}`)).json()) as Invoice;

test('部分付款 → 付清 → 沖正：帳單狀態隨之變化，收據連號，沖正作廢原收據', async ({
  factory,
  apiAs,
}) => {
  const { branch, api, invoices } = await setup(factory, apiAs);
  const invoice = invoices[0]!;
  expect(invoice).toMatchObject({ status: 'OPEN', totalAmount: 10000 });

  const first = await pay(api, invoice.id, 4000);
  expect(first.status(), await first.text()).toBe(201);
  const p1 = (await first.json()) as Payment;
  expect(p1.receipt?.number).toBe(receiptNumber(branch.code, 1));
  expect(await getInvoice(api, invoice.id)).toMatchObject({
    status: 'PARTIALLY_PAID',
    paidAmount: 4000,
    balanceAmount: 6000,
  });

  const second = await pay(api, invoice.id, 6000);
  expect(second.status()).toBe(201);
  const p2 = (await second.json()) as Payment;
  expect(p2.receipt?.number).toBe(receiptNumber(branch.code, 2));
  expect(await getInvoice(api, invoice.id)).toMatchObject({ status: 'PAID', balanceAmount: 0 });

  // 沖正第一筆：新增負數收款、不開收據，原收據作廢，帳單回到部分付款
  const reversed = await api.post(`/payments/${p1.id}/reverse`, { data: { reason: '收錯金額' } });
  expect(reversed.status(), await reversed.text()).toBe(201);
  const r = (await reversed.json()) as Payment;
  expect(r).toMatchObject({ amount: -4000, reversalOfId: p1.id, receipt: null });

  const original = (await (await api.get(`/payments/${p1.id}`)).json()) as Payment;
  expect(original.reversedById).toBe(r.id);
  expect(original.receipt).toBeNull();
  expect(original.receipts).toEqual([
    expect.objectContaining({
      number: receiptNumber(branch.code, 1),
      voidedAt: expect.any(String),
      voidReason: expect.stringContaining('收款沖正'),
    }),
  ]);
  expect(await getInvoice(api, invoice.id)).toMatchObject({
    status: 'PARTIALLY_PAID',
    paidAmount: 6000,
    balanceAmount: 4000,
  });

  // 同一筆不能沖正兩次；沖正紀錄本身不能再沖正
  for (const id of [p1.id, r.id]) {
    const again = await api.post(`/payments/${id}/reverse`, { data: { reason: '重複' } });
    expect(again.status()).toBe(409);
    expect((await again.json()).code).toBe(ErrorCode.CONFLICT);
  }

  // 下一張收據接續編號，作廢的號碼不重用
  const third = await pay(api, invoice.id, 4000);
  expect(((await third.json()) as Payment).receipt?.number).toBe(receiptNumber(branch.code, 3));
});

test('同時收款：收據編號連號、不重複、不跳號', async ({ factory, apiAs, prisma }) => {
  const count = 8;
  const { branch, api, invoices } = await setup(factory, apiAs, count);

  const responses = await Promise.all(invoices.map((i) => pay(api, i.id, 1000)));
  expect(responses.map((r) => r.status())).toEqual(Array<number>(count).fill(201));

  const numbers = (await prisma.receipt.findMany({ where: { branchId: branch.id } }))
    .map((r) => r.number)
    .sort();
  expect(numbers).toEqual(
    Array.from({ length: count }, (_, i) => receiptNumber(branch.code, i + 1)),
  );
});

test('同一張帳單同時各付全額：只有一筆成功，不會超收', async ({ factory, apiAs, prisma }) => {
  const { api, invoices } = await setup(factory, apiAs);
  const invoice = invoices[0]!;

  const responses = await Promise.all(Array.from({ length: 4 }, () => pay(api, invoice.id, 10000)));
  const statuses = responses.map((r) => r.status()).sort();
  expect(statuses).toEqual([201, 422, 422, 422]);

  expect(await getInvoice(api, invoice.id)).toMatchObject({ status: 'PAID', paidAmount: 10000 });
  expect(
    await prisma.payment.count({ where: { allocations: { some: { invoiceId: invoice.id } } } }),
  ).toBe(1);
});

test('收款失敗不占用收據號碼', async ({ factory, apiAs }) => {
  const { branch, api, invoices } = await setup(factory, apiAs);
  const invoice = invoices[0]!;

  const over = await pay(api, invoice.id, 10001);
  expect(over.status()).toBe(422);
  expect((await over.json()).code).toBe(ErrorCode.CONSTRAINT_VIOLATION);

  const ok = await pay(api, invoice.id, 10000);
  expect(ok.status()).toBe(201);
  expect(((await ok.json()) as Payment).receipt?.number).toBe(receiptNumber(branch.code, 1));
});

test('分校隔離：不能沖到其他分校的帳單，也看不到其他分校的收款與收據', async ({
  factory,
  apiAs,
  prisma,
}) => {
  const a = await setup(factory, apiAs);
  const b = await setup(factory, apiAs);
  const bInvoice = b.invoices[0]!;
  const bPayment = (await (await pay(b.api, bInvoice.id, 1000)).json()) as Payment;

  const cross = await pay(a.api, bInvoice.id, 1000);
  expect(cross.status()).toBe(404);
  expect(
    await prisma.payment.count({ where: { allocations: { some: { invoiceId: bInvoice.id } } } }),
  ).toBe(1);

  for (const path of [
    `/invoices/${bInvoice.id}`,
    `/payments/${bPayment.id}`,
    `/receipts/${bPayment.receipt!.id}`,
    `/receipts/${bPayment.receipt!.id}/pdf`,
  ]) {
    const res = await a.api.get(path);
    expect(res.status(), path).toBe(404);
  }
  const reverse = await a.api.post(`/payments/${bPayment.id}/reverse`, { data: { reason: 'x' } });
  expect(reverse.status()).toBe(404);

  const ids = async (path: string) =>
    (
      (await (await a.api.get(path, { params: { pageSize: 100 } })).json()) as {
        items: { id: string }[];
      }
    ).items.map((x) => x.id);
  expect(await ids('/invoices')).toEqual([a.invoices[0]!.id]);
  expect(await ids('/payments')).toEqual([]);
  expect(await ids('/receipts')).toEqual([]);
});

test('主任作廢收據後補開：新收據接續編號，舊收據維持作廢；已沖正的收款不能補開', async ({
  factory,
  apiAs,
}) => {
  const { branch, api, invoices } = await setup(factory, apiAs);
  const manager = await factory.staff(branch.id, 'BRANCH_MANAGER');
  const asManager = await apiAs(manager.id, branch.id);
  const invoice = invoices[0]!;

  const paid = (await (await pay(api, invoice.id, 3000)).json()) as Payment;
  const first = paid.receipt!;
  expect(first.number).toBe(receiptNumber(branch.code, 1));

  // 行政不能作廢收據，也不能補開
  expect(
    (await api.post(`/receipts/${first.id}/void`, { data: { reason: '列印錯誤' } })).status(),
  ).toBe(403);
  const voided = await asManager.post(`/receipts/${first.id}/void`, {
    data: { reason: '列印錯誤' },
  });
  expect(voided.status(), await voided.text()).toBe(200);
  expect((await api.post(`/payments/${paid.id}/reissue-receipt`)).status()).toBe(403);

  // 有效收據作廢後補開：新編號、舊的維持作廢；收款本身與帳單不受影響
  const reissued = await asManager.post(`/payments/${paid.id}/reissue-receipt`);
  expect(reissued.status(), await reissued.text()).toBe(201);
  const after = (await (await api.get(`/payments/${paid.id}`)).json()) as Payment;
  expect(after.receipt?.number).toBe(receiptNumber(branch.code, 2));
  expect(after.receipts).toHaveLength(2);
  expect(after.receipts.find((r) => r.id === first.id)?.voidReason).toBe('列印錯誤');
  expect(await getInvoice(api, invoice.id)).toMatchObject({ paidAmount: 3000 });

  // 仍有有效收據時不能再補開
  const twice = await asManager.post(`/payments/${paid.id}/reissue-receipt`);
  expect(twice.status()).toBe(409);

  // 沖正後收據自動作廢，不能補開
  expect(
    (await api.post(`/payments/${paid.id}/reverse`, { data: { reason: '退費' } })).status(),
  ).toBe(201);
  const reissueReversed = await asManager.post(`/payments/${paid.id}/reissue-receipt`);
  expect(reissueReversed.status()).toBe(409);
  expect((await getInvoice(api, invoice.id)).paidAmount).toBe(0);
});
