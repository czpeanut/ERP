/**
 * 使用者與分校角色管理的端對端測試。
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
import { SESSION_COOKIE } from '../../common/auth/cookies';

process.env.DEV_AUTH = 'true';

const prisma = createPrismaClient();
const tag = `u${Date.now()}`;
const PASSWORD = 'initial-password';
let app: INestApplication;
const ids = {} as Record<'tpe' | 'ntp' | 'hq' | 'manager' | 'ntpManager', string>;
const email = (name: string) => `${tag}-${name}@example.com`;
const http = () => request(app.getHttpServer());
const as = (userId: string, branchId?: string) => {
  const h: Record<string, string> = { [DEV_USER_HEADER]: userId };
  if (branchId) h['x-branch-id'] = branchId;
  return h;
};
const hq = () => as(ids.hq);
const mgr = () => as(ids.manager, ids.tpe);

async function loginToken(name: string, password = PASSWORD): Promise<string> {
  const res = await http()
    .post('/auth/login')
    .send({ email: email(name), password })
    .expect(200);
  const raw = ([] as string[])
    .concat(res.headers['set-cookie'] ?? [])
    .find((c) => c.startsWith(`${SESSION_COOKIE}=`))!;
  return raw.split(';')[0]!.slice(SESSION_COOKIE.length + 1);
}
const withSession = (token: string) => ({ Cookie: `${SESSION_COOKIE}=${token}` });

beforeAll(async () => {
  const branch = (code: string) =>
    prisma.branch.create({ data: { code: `${tag}-${code}`, name: code, county: '臺北市' } });
  const user = (name: string) => prisma.user.create({ data: { email: email(name), name } });
  ids.tpe = (await branch('TPE')).id;
  ids.ntp = (await branch('NTP')).id;
  ids.hq = (await user('hq')).id;
  ids.manager = (await user('manager')).id;
  ids.ntpManager = (await user('ntp-manager')).id;
  await prisma.userBranchRole.createMany({
    data: [
      { userId: ids.hq, branchId: null, role: 'HQ_ADMIN' },
      { userId: ids.manager, branchId: ids.tpe, role: 'BRANCH_MANAGER' },
      { userId: ids.ntpManager, branchId: ids.ntp, role: 'BRANCH_MANAGER' },
    ],
  });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app?.close();
  const users = await prisma.user.findMany({
    where: { email: { startsWith: tag } },
    select: { id: true },
  });
  const userIds = users.map((u) => u.id);
  await prisma.auditLog.deleteMany({
    where: { OR: [{ userId: { in: userIds } }, { entityId: { in: userIds } }] },
  });
  await prisma.userSession.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.userBranchRole.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.branch.deleteMany({ where: { id: { in: [ids.tpe, ids.ntp] } } });
  await prisma.$disconnect();
});

describe('總部管理帳號', () => {
  let userId: string;

  it('新增使用者並指派多個分校的角色', async () => {
    const res = await http()
      .post('/users')
      .set(hq())
      .send({
        email: email('multi'),
        name: '跨校老師',
        password: PASSWORD,
        roles: [
          { branchId: ids.tpe, role: 'TEACHER' },
          { branchId: ids.ntp, role: 'STAFF' },
        ],
      })
      .expect(201);
    userId = res.body.id;
    expect(res.body).toMatchObject({ active: true, hasPassword: true });
    expect(res.body.roles.map((r: { role: string }) => r.role).sort()).toEqual([
      'STAFF',
      'TEACHER',
    ]);
    expect(JSON.stringify(res.body)).not.toContain('argon2');
  });

  it('email 重複（不分大小寫）→ 409', async () => {
    const res = await http()
      .post('/users')
      .set(hq())
      .send({ email: email('multi').toUpperCase(), name: 'x' })
      .expect(409);
    expect(res.body.code).toBe('DUPLICATE');
  });

  it('角色範圍：HQ_ADMIN 不可指定分校、分校角色必須指定分校', async () => {
    await http()
      .post(`/users/${userId}/roles`)
      .set(hq())
      .send({ role: 'HQ_ADMIN', branchId: ids.tpe })
      .expect(422);
    await http().post(`/users/${userId}/roles`).set(hq()).send({ role: 'STAFF' }).expect(422);
    await http()
      .post(`/users/${userId}/roles`)
      .set(hq())
      .send({ role: 'TEAM_LEADER', branchId: ids.tpe })
      .expect(422);
    await http()
      .post(`/users/${userId}/roles`)
      .set(hq())
      .send({ role: 'REGION_MANAGER' })
      .expect(422);
  });

  it('區主任：每間負責的分校各指派一次；團隊負責人不綁分校', async () => {
    for (const branchId of [ids.tpe, ids.ntp]) {
      await http()
        .post(`/users/${userId}/roles`)
        .set(hq())
        .send({ role: 'REGION_MANAGER', branchId })
        .expect(201);
    }
    const res = await http()
      .post(`/users/${userId}/roles`)
      .set(hq())
      .send({ role: 'TEAM_LEADER' })
      .expect(201);
    const roles = res.body.roles.map((r: { role: string; branchId: string | null }) => [
      r.role,
      r.branchId,
    ]);
    expect(roles).toEqual(
      expect.arrayContaining([
        ['REGION_MANAGER', ids.tpe],
        ['REGION_MANAGER', ids.ntp],
        ['TEAM_LEADER', null],
      ]),
    );
    for (const r of res.body.roles.filter((x: { role: string }) =>
      ['REGION_MANAGER', 'TEAM_LEADER'].includes(x.role),
    )) {
      await http().delete(`/users/${userId}/roles/${r.id}`).set(hq()).expect(200);
    }
  });

  it('可指派任一分校的任一角色，重複指派 → 409，可移除', async () => {
    const res = await http()
      .post(`/users/${userId}/roles`)
      .set(hq())
      .send({ branchId: ids.ntp, role: 'BRANCH_MANAGER' })
      .expect(201);
    const added = res.body.roles.find((r: { role: string }) => r.role === 'BRANCH_MANAGER');
    await http()
      .post(`/users/${userId}/roles`)
      .set(hq())
      .send({ branchId: ids.ntp, role: 'BRANCH_MANAGER' })
      .expect(409);
    const removed = await http().delete(`/users/${userId}/roles/${added.id}`).set(hq()).expect(200);
    expect(removed.body.roles).toHaveLength(2);
  });

  it('停用帳號：無法登入，已登入的 Session 立即失效', async () => {
    const token = await loginToken('multi');
    await http().get('/auth/me').set(withSession(token)).expect(200);
    await http().patch(`/users/${userId}`).set(hq()).send({ active: false }).expect(200);
    await http().get('/auth/me').set(withSession(token)).expect(401);
    await http()
      .post('/auth/login')
      .send({ email: email('multi'), password: PASSWORD })
      .expect(401);
    const sessions = await prisma.userSession.findMany({ where: { userId } });
    expect(sessions.every((s) => s.revokedAt !== null)).toBe(true);
    await http().patch(`/users/${userId}`).set(hq()).send({ active: true }).expect(200);
  });

  it('重設密碼：舊 Session 失效、解除鎖定', async () => {
    const token = await loginToken('multi');
    await prisma.user.update({
      where: { id: userId },
      data: { lockedUntil: new Date(Date.now() + 600_000) },
    });
    await http()
      .post(`/users/${userId}/password`)
      .set(hq())
      .send({ password: 'new-password-1' })
      .expect(204);
    await http().get('/auth/me').set(withSession(token)).expect(401);
    await loginToken('multi', 'new-password-1');
  });

  it('不能停用自己、不能移除自己的總部管理者角色', async () => {
    await http().patch(`/users/${ids.hq}`).set(hq()).send({ active: false }).expect(422);
    const me = await http().get(`/users/${ids.hq}`).set(hq()).expect(200);
    await http().delete(`/users/${ids.hq}/roles/${me.body.roles[0].id}`).set(hq()).expect(422);
  });

  it('分校主任不能使用總部 API', async () => {
    await http().get('/users').set(as(ids.manager)).expect(403);
    await http()
      .post('/users')
      .set(as(ids.manager))
      .send({ email: email('x'), name: 'x' })
      .expect(403);
  });

  it('寫入稽核日誌', async () => {
    const actions = await prisma.auditLog.findMany({
      where: { entity: 'users', entityId: userId },
      select: { action: true },
    });
    expect(actions.map((a) => a.action)).toEqual(
      expect.arrayContaining(['create', 'deactivate', 'update', 'set-password']),
    );
    const roleLogs = await prisma.auditLog.count({
      where: { entity: 'user_branch_roles', userId: ids.hq },
    });
    expect(roleLogs).toBeGreaterThanOrEqual(4);
    const logs = await prisma.auditLog.findMany({
      where: { entityId: userId },
      select: { before: true, after: true },
    });
    expect(JSON.stringify(logs)).not.toContain('argon2');
  });
});

describe('分校主任管理本分校帳號', () => {
  let staffId: string;

  it('新增本分校的行政帳號', async () => {
    const res = await http()
      .post('/branch-users')
      .set(mgr())
      .send({ email: email('staff'), name: '行政', password: PASSWORD, role: 'STAFF' })
      .expect(201);
    staffId = res.body.id;
    expect(res.body.roles).toEqual([expect.objectContaining({ branchId: ids.tpe, role: 'STAFF' })]);
    const log = await prisma.auditLog.findFirst({
      where: { entity: 'user_branch_roles', userId: ids.manager },
    });
    expect(log?.branchId).toBe(ids.tpe);
  });

  it('無法指派 BRANCH_MANAGER 或 HQ_ADMIN', async () => {
    for (const role of ['BRANCH_MANAGER', 'HQ_ADMIN']) {
      await http()
        .post('/branch-users')
        .set(mgr())
        .send({ email: email(`bad-${role}`), name: 'x', password: PASSWORD, role })
        .expect(400);
      const res = await http().put(`/branch-users/${staffId}/roles/${role}`).set(mgr()).expect(403);
      expect(res.body.code).toBe('FORBIDDEN');
    }
    const roles = await prisma.userBranchRole.findMany({ where: { userId: staffId } });
    expect(roles.map((r) => r.role)).toEqual(['STAFF']);
  });

  it('無法指派其他分校的角色', async () => {
    // 以其他分校為操作分校 → 守衛擋下
    await http()
      .put(`/branch-users/${staffId}/roles/TEACHER`)
      .set(as(ids.manager, ids.ntp))
      .expect(403);
    await http()
      .post('/branch-users')
      .set(as(ids.manager, ids.ntp))
      .send({ email: email('ntp-x'), name: 'x', password: PASSWORD, role: 'STAFF' })
      .expect(403);
    // body 帶分校 ID 也無效（不接受未宣告的欄位）
    await http()
      .post('/branch-users')
      .set(mgr())
      .send({
        email: email('ntp-y'),
        name: 'y',
        password: PASSWORD,
        role: 'STAFF',
        branchId: ids.ntp,
      })
      .expect(400);
    expect(
      await prisma.userBranchRole.count({ where: { userId: staffId, branchId: ids.ntp } }),
    ).toBe(0);
  });

  it('指派與移除本分校的 TEACHER 角色', async () => {
    const res = await http().put(`/branch-users/${staffId}/roles/TEACHER`).set(mgr()).expect(200);
    expect(res.body.roles.map((r: { role: string }) => r.role).sort()).toEqual([
      'STAFF',
      'TEACHER',
    ]);
    await http().delete(`/branch-users/${staffId}/roles/TEACHER`).set(mgr()).expect(200);
    await http().delete(`/branch-users/${staffId}/roles/TEACHER`).set(mgr()).expect(404);
  });

  it('不能移除本分校的主任角色', async () => {
    await http().delete(`/branch-users/${ids.manager}/roles/BRANCH_MANAGER`).set(mgr()).expect(403);
  });

  it('列表只看得到本分校的帳號與角色', async () => {
    // 讓 staff 也在新北有角色（總部指派），台北主任不應看到
    await http()
      .post(`/users/${staffId}/roles`)
      .set(hq())
      .send({ branchId: ids.ntp, role: 'TEACHER' })
      .expect(201);
    const res = await http().get(`/branch-users?q=${tag}`).set(mgr()).expect(200);
    const staff = res.body.items.find((u: { id: string }) => u.id === staffId);
    expect(staff.roles).toEqual([expect.objectContaining({ branchId: ids.tpe, role: 'STAFF' })]);
    expect(res.body.items.map((u: { id: string }) => u.id)).not.toContain(ids.ntpManager);
  });

  it('重設密碼只限僅屬於本分校行政或老師的帳號', async () => {
    // staff 在新北也有角色 → 不可由台北主任重設
    await http()
      .post(`/branch-users/${staffId}/password`)
      .set(mgr())
      .send({ password: 'branch-reset-1' })
      .expect(403);
    const teacher = await http()
      .post('/branch-users')
      .set(mgr())
      .send({ email: email('teacher'), name: '老師', password: PASSWORD, role: 'TEACHER' })
      .expect(201);
    await http()
      .post(`/branch-users/${teacher.body.id}/password`)
      .set(mgr())
      .send({ password: 'branch-reset-1' })
      .expect(204);
    await loginToken('teacher', 'branch-reset-1');
    // 主任與總部帳號也不可
    await http()
      .post(`/branch-users/${ids.ntpManager}/password`)
      .set(mgr())
      .send({ password: 'branch-reset-1' })
      .expect(403);
  });

  it('行政不能管理帳號', async () => {
    const token = await loginToken('teacher', 'branch-reset-1');
    await http()
      .get('/branch-users')
      .set({ ...withSession(token), 'x-branch-id': ids.tpe })
      .expect(403);
  });
});

describe('修改自己的密碼', () => {
  it('需要目前的密碼；成功後所有 Session 失效', async () => {
    await http()
      .post('/branch-users')
      .set(mgr())
      .send({ email: email('self'), name: '自己', password: PASSWORD, role: 'STAFF' })
      .expect(201);
    const token = await loginToken('self');
    await http()
      .post('/me/password')
      .set(withSession(token))
      .send({ currentPassword: 'wrong-password', newPassword: 'another-pass' })
      .expect(401);
    await http()
      .post('/me/password')
      .set(withSession(token))
      .send({ currentPassword: PASSWORD, newPassword: 'short' })
      .expect(400);
    await http()
      .post('/me/password')
      .set(withSession(token))
      .send({ currentPassword: PASSWORD, newPassword: 'another-pass' })
      .expect(204);
    await http().get('/auth/me').set(withSession(token)).expect(401);
    await loginToken('self', 'another-pass');
  });
});
