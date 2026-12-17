/**
 * 報名 → 帳單（A3 報名、A2 排課、A1 帳務）的跨模組流程。
 *
 * 單一模組的測試各自通過，不代表模組之間的語意一致：例如「已取消的未來課堂算不算尚未上」
 * 由排課決定插班起始堂次，再由帳務決定插班金額。這裡從 API 一路走到帳單金額，
 * 任何一邊改了規則都會在這裡被發現。
 */
import type { APIRequestContext } from '@playwright/test';
import { ErrorCode, prorateByRemainingSessions } from '@erp/shared';
import { addDays, taipeiToday, weekdayOf } from '../src/dates';
import { expect, test } from '../src/fixtures';

interface Invoice {
  id: string;
  number: string;
  enrollmentId: string | null;
  status: string;
  totalAmount: number;
  balanceAmount: number;
  lines: { kind: string; amount: number }[];
}

test('班級沒有預設收費方案 → 報名 409，報名、稽核、帳單都不留下', async ({
  factory,
  apiAs,
  prisma,
}) => {
  const branch = await factory.branch();
  const staff = await factory.staff(branch.id);
  const klass = await factory.class({ branchId: branch.id, fees: null });
  const student = await factory.student();

  const res = await (
    await apiAs(staff.id, branch.id)
  ).post(`/classes/${klass.id}/enrollments`, { data: { studentId: student.id } });

  expect(res.status()).toBe(409);
  expect((await res.json()).code).toBe(ErrorCode.CONFLICT);
  expect(await prisma.enrollment.count({ where: { studentId: student.id } })).toBe(0);
  expect(await prisma.invoice.count({ where: { studentId: student.id } })).toBe(0);
  expect(
    await prisma.auditLog.count({ where: { entity: 'enrollments', branchId: branch.id } }),
  ).toBe(0);
});

test('開班前報名：帳單收全額，明細與預設收費方案一致', async ({ factory, apiAs }) => {
  const branch = await factory.branch();
  const staff = await factory.staff(branch.id);
  const klass = await factory.class({
    branchId: branch.id,
    fees: { tuition: 12000, material: 800 },
  });
  const student = await factory.student();
  const api = await apiAs(staff.id, branch.id);

  const enrolled = await api.post(`/classes/${klass.id}/enrollments`, {
    data: { studentId: student.id },
  });
  expect(enrolled.status()).toBe(201);
  const enrollment = (await enrolled.json()) as { id: string; startSessionSeq: number };
  expect(enrollment.startSessionSeq).toBe(1);

  const invoice = await invoiceOf(api, student.id, enrollment.id);
  expect(invoice).toMatchObject({ status: 'OPEN', totalAmount: 12800, balanceAmount: 12800 });
  expect(invoice.lines.map((l) => [l.kind, l.amount]).sort()).toEqual([
    ['MATERIAL', 800],
    ['TUITION', 12000],
  ]);
});

test('指定插班堂次：學費依剩餘堂數比例四捨五入，教材費收全額', async ({ factory, apiAs }) => {
  const branch = await factory.branch();
  const staff = await factory.staff(branch.id);
  const klass = await factory.class({
    branchId: branch.id,
    totalSessions: 12,
    fees: { tuition: 10000, material: 800 },
  });
  const student = await factory.student();
  const api = await apiAs(staff.id, branch.id);

  const enrolled = await api.post(`/classes/${klass.id}/enrollments`, {
    data: { studentId: student.id, startSessionSeq: 5 },
  });
  expect(enrolled.status()).toBe(201);
  const { id } = (await enrolled.json()) as { id: string };

  // 12 堂從第 5 堂起：剩 8 堂，10000 × 8 / 12 = 6666.67 → 6667
  const invoice = await invoiceOf(api, student.id, id);
  expect(invoice.lines.find((l) => l.kind === 'TUITION')?.amount).toBe(6667);
  expect(invoice.totalAmount).toBe(6667 + 800);
});

test('排課 → 取消未來的一堂 → 開課後插班不指定堂次 → 從取消的那堂起算，帳單比例正確', async ({
  factory,
  apiAs,
}) => {
  const totalSessions = 12;
  const tuition = 12000;
  const material = 500;
  // 每週上一次課，星期幾選「明天」，所以今天無論幾點都沒有課：
  // 第 1–6 堂在過去，第 7 堂是明天。
  const tomorrow = addDays(taipeiToday(), 1);
  const termStart = addDays(tomorrow, -7 * 6);

  const branch = await factory.branch();
  const staff = await factory.staff(branch.id);
  const teacher = await factory.teacher({ branchIds: [branch.id] });
  await factory.availability(teacher.id);
  const klass = await factory.class({
    branchId: branch.id,
    termStart,
    termEnd: addDays(termStart, 7 * totalSessions + 14),
    totalSessions,
    fees: { tuition, material },
  });
  const student = await factory.student();
  const api = await apiAs(staff.id, branch.id);

  // 排課：每週一次 19:00–21:00，展開成課堂
  const rule = await api.post(`/classes/${klass.id}/schedules`, {
    data: {
      weekday: weekdayOf(tomorrow),
      startMinute: 19 * 60,
      endMinute: 21 * 60,
      teacherId: teacher.id,
      effectiveFrom: termStart,
    },
  });
  expect(rule.status(), await rule.text()).toBe(201);
  const generated = await api.post(`/classes/${klass.id}/sessions/generate`, { data: {} });
  expect(generated.status(), await generated.text()).toBe(200);
  expect((await generated.json()).created).toBe(true);
  const sessions = (
    (await generated.json()) as { sessions: { id: string; seq: number; date: string }[] }
  ).sessions;
  expect(sessions).toHaveLength(totalSessions);
  const next = sessions.find((s) => s.date === tomorrow);
  expect(next?.seq).toBe(7);

  // 取消明天那堂（之後會補課、沿用原堂次）
  const cancelled = await api.post(`/sessions/${next!.id}/cancel`, {
    data: { reason: '颱風停課' },
  });
  expect(cancelled.status(), await cancelled.text()).toBe(200);

  // 插班不指定堂次：已取消的未來課堂算「尚未上」，所以從第 7 堂起
  const enrolled = await api.post(`/classes/${klass.id}/enrollments`, {
    data: { studentId: student.id },
  });
  expect(enrolled.status(), await enrolled.text()).toBe(201);
  const enrollment = (await enrolled.json()) as { id: string; startSessionSeq: number };
  expect(enrollment.startSessionSeq).toBe(7);

  const remaining = totalSessions - 7 + 1;
  const expectedTuition = prorateByRemainingSessions(tuition, remaining, totalSessions);
  const invoice = await invoiceOf(api, student.id, enrollment.id);
  expect(invoice.lines.find((l) => l.kind === 'TUITION')?.amount).toBe(expectedTuition);
  expect(invoice.totalAmount).toBe(expectedTuition + material);
});

test('同一分校同時報名：帳單編號連號、不重複、不跳號', async ({ factory, apiAs, prisma }) => {
  const count = 8;
  const branch = await factory.branch();
  const staff = await factory.staff(branch.id);
  const klass = await factory.class({ branchId: branch.id, capacity: count });
  const students = await Promise.all(Array.from({ length: count }, () => factory.student()));
  const api = await apiAs(staff.id, branch.id);

  const responses = await Promise.all(
    students.map((s) =>
      api.post(`/classes/${klass.id}/enrollments`, { data: { studentId: s.id } }),
    ),
  );
  expect(responses.map((r) => r.status())).toEqual(Array<number>(count).fill(201));

  const year = taipeiToday().slice(0, 4);
  const numbers = (await prisma.invoice.findMany({ where: { branchId: branch.id } }))
    .map((i) => i.number)
    .sort();
  expect(numbers).toEqual(
    Array.from({ length: count }, (_, i) => `INV-${year}-${String(i + 1).padStart(6, '0')}`),
  );
});

async function invoiceOf(
  api: APIRequestContext,
  studentId: string,
  enrollmentId: string,
): Promise<Invoice> {
  const list = await api.get('/invoices', { params: { studentId } });
  expect(list.status()).toBe(200);
  const items = ((await list.json()) as { items: Invoice[] }).items.filter(
    (i) => i.enrollmentId === enrollmentId,
  );
  expect(items).toHaveLength(1);
  const detail = await api.get(`/invoices/${items[0]!.id}`);
  expect(detail.status()).toBe(200);
  return (await detail.json()) as Invoice;
}
