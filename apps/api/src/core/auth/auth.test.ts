/**
 * 帳號密碼登入與 Session 的端對端測試（不使用開發用標頭）。
 * 測試資料使用隨機代碼建立，測試結束時刪除。
 */
import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '@erp/db';
import { AppModule } from '../../app.module';
import { SESSION_COOKIE } from '../../common/auth/cookies';
import { hashPassword } from './password';
import { SessionsService } from './sessions.service';

const prisma = createPrismaClient();
const tag = `l${Date.now()}`;
const PASSWORD = 'correct horse battery';
let app: INestApplication;
const ids = {} as Record<'tpe' | 'manager' | 'locked' | 'inactive', string>;
const email = (name: string) => `${tag}-${name}@example.com`;
const http = () => request(app.getHttpServer());

/** 從 Set-Cookie 取出 erp_session 的值與屬性。 */
function sessionCookie(res: request.Response): { value: string; raw: string } {
  const raw = ([] as string[])
    .concat(res.headers['set-cookie'] ?? [])
    .find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  if (!raw) throw new Error('no session cookie');
  return { value: raw.split(';')[0]!.slice(SESSION_COOKIE.length + 1), raw };
}
const withSession = (token: string) => ({ Cookie: `${SESSION_COOKIE}=${token}` });
const login = (name: string, password = PASSWORD) =>
  http()
    .post('/auth/login')
    .send({ email: email(name), password });

beforeAll(async () => {
  process.env.DEV_AUTH = 'false';
  const passwordHash = await hashPassword(PASSWORD);
  ids.tpe = (
    await prisma.branch.create({ data: { code: `${tag}-TPE`, name: '台北', county: '臺北市' } })
  ).id;
  const user = (name: string, active = true) =>
    prisma.user.create({ data: { email: email(name), name, passwordHash, active } });
  ids.manager = (await user('manager')).id;
  ids.locked = (await user('locked')).id;
  ids.inactive = (await user('inactive', false)).id;
  await prisma.userBranchRole.create({
    data: { userId: ids.manager, branchId: ids.tpe, role: 'BRANCH_MANAGER' },
  });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  process.env.DEV_AUTH = 'true';
  await app?.close();
  const userIds = [ids.manager, ids.locked, ids.inactive];
  await prisma.auditLog.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.userSession.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.userBranchRole.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.branch.deleteMany({ where: { id: ids.tpe } });
  await prisma.$disconnect();
});

describe('登入', () => {
  let token: string;

  it('密碼以 argon2id 雜湊', async () => {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: ids.manager } });
    expect(u.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it('登入成功：設定 httpOnly + Secure + SameSite=Lax 的 cookie，回傳使用者與角色', async () => {
    const res = await login('manager').expect(200);
    const cookie = sessionCookie(res);
    token = cookie.value;
    expect(cookie.raw).toMatch(/HttpOnly/i);
    expect(cookie.raw).toMatch(/Secure/i);
    expect(cookie.raw).toMatch(/SameSite=Lax/i);
    expect(res.body).toMatchObject({
      id: ids.manager,
      email: email('manager'),
      roles: [{ branchId: ids.tpe, branchName: '台北', role: 'BRANCH_MANAGER' }],
    });
    // 資料庫只存 token 的雜湊
    const sessions = await prisma.userSession.findMany({ where: { userId: ids.manager } });
    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.tokenHash).not.toBe(token);
  });

  it('email 不分大小寫', async () => {
    await http()
      .post('/auth/login')
      .send({ email: email('manager').toUpperCase(), password: PASSWORD })
      .expect(200);
  });

  it('帶 Session cookie 可使用 API；權限守衛照常運作', async () => {
    const me = await http().get('/auth/me').set(withSession(token)).expect(200);
    expect(me.body.id).toBe(ids.manager);
    await http()
      .get('/branches/current')
      .set({ ...withSession(token), 'x-branch-id': ids.tpe })
      .expect(200);
    await http().get('/branches').set(withSession(token)).expect(403);
  });

  it('沒有或無效的 cookie → 401', async () => {
    await http().get('/auth/me').expect(401);
    await http().get('/auth/me').set(withSession('garbage')).expect(401);
  });

  it('密碼錯誤或帳號不存在：一樣的錯誤訊息', async () => {
    const a = await login('manager', 'wrong-password').expect(401);
    const b = await login('nobody').expect(401);
    expect(a.body).toMatchObject({ code: 'UNAUTHENTICATED', message: '帳號或密碼錯誤' });
    expect(b.body.message).toBe(a.body.message);
  });

  it('登出後 Session 立即失效，cookie 被清除', async () => {
    const res = await http().post('/auth/logout').set(withSession(token)).expect(204);
    expect(sessionCookie(res).value).toBe('');
    await http().get('/auth/me').set(withSession(token)).expect(401);
    // 未登入時登出也回 204
    await http().post('/auth/logout').expect(204);
  });

  it('寫入稽核日誌（login／login-failed／logout）', async () => {
    const logs = await prisma.auditLog.findMany({
      where: { entity: 'users', entityId: ids.manager },
      orderBy: { id: 'asc' },
    });
    expect(logs.map((l) => l.action)).toEqual(['login', 'login', 'login-failed', 'logout']);
  });
});

describe('鎖定', () => {
  it('連續失敗 5 次鎖定 15 分鐘，鎖定中正確密碼也不能登入', async () => {
    for (let i = 0; i < 4; i++) await login('locked', 'wrong').expect(401);
    const fifth = await login('locked', 'wrong').expect(401);
    expect(fifth.body.message).toContain('鎖定');
    const lockedUntil = new Date(fifth.body.details.lockedUntil).getTime();
    expect(lockedUntil - Date.now()).toBeGreaterThan(14 * 60_000);
    expect(lockedUntil - Date.now()).toBeLessThanOrEqual(15 * 60_000);

    const res = await login('locked').expect(401);
    expect(res.body.message).toContain('鎖定');
  });

  it('鎖定時間過後可以登入，失敗次數歸零', async () => {
    await prisma.user.update({
      where: { id: ids.locked },
      data: { lockedUntil: new Date(Date.now() - 1000) },
    });
    await login('locked').expect(200);
    const u = await prisma.user.findUniqueOrThrow({ where: { id: ids.locked } });
    expect(u).toMatchObject({ failedLoginCount: 0, lockedUntil: null });
  });

  it('成功登入後重新計算失敗次數', async () => {
    for (let i = 0; i < 4; i++) await login('locked', 'wrong').expect(401);
    await login('locked').expect(200);
    await login('locked', 'wrong').expect(401);
    const u = await prisma.user.findUniqueOrThrow({ where: { id: ids.locked } });
    expect(u).toMatchObject({ failedLoginCount: 1, lockedUntil: null });
  });
});

describe('停用與失效', () => {
  it('停用的帳號無法登入', async () => {
    const res = await login('inactive').expect(401);
    expect(res.body.message).toBe('帳號或密碼錯誤');
  });

  it('帳號停用後，已登入的 Session 立即失效', async () => {
    const token = sessionCookie(await login('manager').expect(200)).value;
    await http().get('/auth/me').set(withSession(token)).expect(200);
    await prisma.user.update({ where: { id: ids.manager }, data: { active: false } });
    try {
      await http().get('/auth/me').set(withSession(token)).expect(401);
    } finally {
      await prisma.user.update({ where: { id: ids.manager }, data: { active: true } });
    }
  });

  it('revokeAllForUser 撤銷使用者所有 Session', async () => {
    const t1 = sessionCookie(await login('manager').expect(200)).value;
    const t2 = sessionCookie(await login('manager').expect(200)).value;
    expect(await app.get(SessionsService).revokeAllForUser(ids.manager)).toBeGreaterThanOrEqual(2);
    await http().get('/auth/me').set(withSession(t1)).expect(401);
    await http().get('/auth/me').set(withSession(t2)).expect(401);
  });

  it('過期或閒置過久的 Session 失效', async () => {
    const token = sessionCookie(await login('manager').expect(200)).value;
    const latest = await prisma.userSession.findFirstOrThrow({
      where: { userId: ids.manager, revokedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    await prisma.userSession.update({
      where: { id: latest.id },
      data: { lastSeenAt: new Date(Date.now() - 13 * 3600_000) },
    });
    await http().get('/auth/me').set(withSession(token)).expect(401);

    const token2 = sessionCookie(await login('manager').expect(200)).value;
    await prisma.userSession.updateMany({
      where: { userId: ids.manager, revokedAt: null },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await http().get('/auth/me').set(withSession(token2)).expect(401);
  });

  it('DEV_AUTH 關閉時開發用標頭無效', async () => {
    await http().get('/auth/me').set('x-dev-user-id', ids.manager).expect(401);
  });
});
