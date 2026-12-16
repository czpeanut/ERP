import { ErrorCode } from '@erp/shared';
import { expect, test } from '../src/fixtures';

test('健康檢查不需登入', async ({ apiAs }) => {
  const api = await apiAs();
  const res = await api.get('/health');
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ status: 'ok', database: 'ok' });
});

test('未登入呼叫需登入的 API 回 401', async ({ apiAs }) => {
  const api = await apiAs();
  const res = await api.get('/me/branches');
  expect(res.status()).toBe(401);
  expect((await res.json()).code).toBe(ErrorCode.UNAUTHENTICATED);
});

test('/me/branches 只列出使用者有角色的分校', async ({ factory, apiAs }) => {
  const a = await factory.branch();
  const b = await factory.branch();
  const staff = await factory.staff(a.id);

  const res = await (await apiAs(staff.id)).get('/me/branches');
  expect(res.status()).toBe(200);
  const ids = ((await res.json()) as { id: string }[]).map((x) => x.id);
  expect(ids).toEqual([a.id]);
  expect(ids).not.toContain(b.id);
});

test('總部管理者在 /me/branches 看得到所有啟用中的分校', async ({ factory, apiAs }) => {
  const a = await factory.branch();
  const b = await factory.branch();
  const closed = await factory.branch({ active: false });
  const hq = await factory.hqAdmin();

  const res = await (await apiAs(hq.id)).get('/me/branches');
  expect(res.status()).toBe(200);
  const ids = ((await res.json()) as { id: string }[]).map((x) => x.id);
  expect(ids).toEqual(expect.arrayContaining([a.id, b.id]));
  expect(ids).not.toContain(closed.id);
});

test('分校層級 API 只能存取自己有權限的分校', async ({ factory, apiAs }) => {
  const a = await factory.branch({ travelBufferMinutes: 45 });
  const b = await factory.branch();
  const staff = await factory.staff(a.id);

  const own = await (await apiAs(staff.id, a.id)).get('/branches/current');
  expect(own.status()).toBe(200);
  expect(await own.json()).toMatchObject({ id: a.id, code: a.code, travelBufferMinutes: 45 });

  const other = await (await apiAs(staff.id, b.id)).get('/branches/current');
  expect(other.status()).toBe(403);
  expect((await other.json()).code).toBe(ErrorCode.FORBIDDEN);
});
