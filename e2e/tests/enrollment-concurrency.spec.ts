/**
 * 報名的並行與邊界情境：對整個系統（真實連線池、多個同時進行的 HTTP 請求）驗證
 * 名額不超賣、不重複報名、不重複退班，以及報名與稽核紀錄在同一交易內寫入。
 */
import { ErrorCode } from '@erp/shared';
import type { APIResponse } from '@playwright/test';
import { expect, test } from '../src/fixtures';

const statuses = (responses: APIResponse[]) => responses.map((r) => r.status()).sort();

test.describe('報名並行', () => {
  test('同時送出的報名不會超過人數上限', async ({ factory, apiAs, prisma }) => {
    const capacity = 3;
    const attempts = 10;
    const branch = await factory.branch();
    const staff = await factory.staff(branch.id);
    const klass = await factory.class({ branchId: branch.id, capacity });
    const students = await Promise.all(Array.from({ length: attempts }, () => factory.student()));

    const api = await apiAs(staff.id, branch.id);
    const responses = await Promise.all(
      students.map((s) =>
        api.post(`/classes/${klass.id}/enrollments`, { data: { studentId: s.id } }),
      ),
    );

    expect(statuses(responses)).toEqual([
      ...Array<number>(capacity).fill(201),
      ...Array<number>(attempts - capacity).fill(409),
    ]);
    for (const r of responses.filter((r) => r.status() === 409)) {
      expect((await r.json()).code).toBe(ErrorCode.CONFLICT);
    }
    expect(await prisma.enrollment.count({ where: { classId: klass.id, status: 'ACTIVE' } })).toBe(
      capacity,
    );
  });

  test('同一位學生同時重複報名同一班，只成功一次', async ({ factory, apiAs, prisma }) => {
    const branch = await factory.branch();
    const staff = await factory.staff(branch.id);
    const klass = await factory.class({ branchId: branch.id, capacity: 20 });
    const student = await factory.student();

    const api = await apiAs(staff.id, branch.id);
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        api.post(`/classes/${klass.id}/enrollments`, { data: { studentId: student.id } }),
      ),
    );

    expect(statuses(responses)).toEqual([201, 409, 409, 409, 409]);
    expect(await prisma.enrollment.count({ where: { classId: klass.id } })).toBe(1);
  });

  test('同一筆報名同時退班，只成功一次，稽核只記一筆', async ({ factory, apiAs, prisma }) => {
    const branch = await factory.branch();
    const staff = await factory.staff(branch.id);
    const klass = await factory.class({ branchId: branch.id });
    const student = await factory.student();
    const api = await apiAs(staff.id, branch.id);
    const created = await api.post(`/classes/${klass.id}/enrollments`, {
      data: { studentId: student.id },
    });
    expect(created.status()).toBe(201);
    const { id } = (await created.json()) as { id: string };

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        api.post(`/enrollments/${id}/withdraw`, { data: { reason: '家長要求' } }),
      ),
    );

    expect(statuses(responses)).toEqual([200, 409, 409, 409, 409]);
    const enrollment = await prisma.enrollment.findUniqueOrThrow({ where: { id } });
    expect(enrollment.status).toBe('WITHDRAWN');
    expect(
      await prisma.auditLog.count({
        where: { entity: 'enrollments', entityId: id, action: 'withdraw' },
      }),
    ).toBe(1);
  });
});

test.describe('名額邊界', () => {
  test('額滿時回報上限與在讀人數；退班釋出名額後可以再報名', async ({ factory, apiAs }) => {
    const branch = await factory.branch();
    const staff = await factory.staff(branch.id);
    const klass = await factory.class({ branchId: branch.id, capacity: 1 });
    const [first, second] = await Promise.all([factory.student(), factory.student()]);
    const api = await apiAs(staff.id, branch.id);
    const enroll = (studentId: string) =>
      api.post(`/classes/${klass.id}/enrollments`, { data: { studentId } });

    const a = await enroll(first.id);
    expect(a.status()).toBe(201);
    const full = await enroll(second.id);
    expect(full.status()).toBe(409);
    expect(await full.json()).toMatchObject({
      code: ErrorCode.CONFLICT,
      details: { capacity: 1, activeEnrollmentCount: 1 },
    });

    const { id } = (await a.json()) as { id: string };
    expect((await api.post(`/enrollments/${id}/withdraw`, { data: {} })).status()).toBe(200);
    expect((await enroll(second.id)).status()).toBe(201);
  });
});

test('報名與稽核紀錄在同一交易寫入：成功必有稽核，失敗不留任何紀錄', async ({
  factory,
  apiAs,
  prisma,
}) => {
  const branch = await factory.branch();
  const staff = await factory.staff(branch.id);
  const klass = await factory.class({ branchId: branch.id, capacity: 20 });
  const student = await factory.student();
  const inactive = await prisma.student.update({
    where: { id: (await factory.student()).id },
    data: { active: false },
  });
  const api = await apiAs(staff.id, branch.id);

  const ok = await api.post(`/classes/${klass.id}/enrollments`, {
    data: { studentId: student.id },
  });
  expect(ok.status()).toBe(201);
  const { id } = (await ok.json()) as { id: string };
  const logs = await prisma.auditLog.findMany({ where: { entity: 'enrollments', entityId: id } });
  expect(logs).toEqual([
    expect.objectContaining({ action: 'create', userId: staff.id, branchId: branch.id }),
  ]);

  const rejected = await api.post(`/classes/${klass.id}/enrollments`, {
    data: { studentId: inactive.id },
  });
  expect(rejected.status()).toBe(422);
  expect(await prisma.enrollment.count({ where: { studentId: inactive.id } })).toBe(0);
});
