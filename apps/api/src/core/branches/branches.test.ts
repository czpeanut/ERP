/**
 * 分校管理與分校設定的端對端測試。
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
const tag = `B${Date.now() % 1e8}`; // 分校代碼最多 16 字
let app: INestApplication;
const ids = {} as Record<'tpe' | 'hq' | 'manager' | 'staff', string>;

const as = (userId: string, branchId?: string) => {
  const h: Record<string, string> = { [DEV_USER_HEADER]: userId };
  if (branchId) h['x-branch-id'] = branchId;
  return h;
};
const http = () => request(app.getHttpServer());

beforeAll(async () => {
  const user = (name: string) =>
    prisma.user.create({ data: { email: `${tag}-${name}@example.com`, name } });
  ids.tpe = (
    await prisma.branch.create({
      data: { code: `${tag}-TPE`, name: 'TPE', county: '臺北市' },
    })
  ).id;
  ids.hq = (await user('hq')).id;
  ids.manager = (await user('manager')).id;
  ids.staff = (await user('staff')).id;
  await prisma.userBranchRole.createMany({
    data: [
      { userId: ids.hq, branchId: null, role: 'HQ_ADMIN' },
      { userId: ids.manager, branchId: ids.tpe, role: 'BRANCH_MANAGER' },
      { userId: ids.staff, branchId: ids.tpe, role: 'STAFF' },
    ],
  });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app?.close();
  const userIds = [ids.hq, ids.manager, ids.staff];
  const branches = await prisma.branch.findMany({
    where: { code: { startsWith: tag } },
    select: { id: true },
  });
  const branchIds = branches.map((b) => b.id);
  await prisma.auditLog.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.userBranchRole.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.branchSetting.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.branch.deleteMany({ where: { id: { in: branchIds } } });
  await prisma.$disconnect();
});

describe('分校管理（總部）', () => {
  let newId: string;

  it('總部可新增分校，設定未指定的欄位使用預設值', async () => {
    const res = await http()
      .post('/branches')
      .set(as(ids.hq))
      .send({
        code: `${tag}-NEW`,
        name: '新分校',
        county: '新北市',
        setting: { invoiceDueDays: 10 },
      })
      .expect(201);
    newId = res.body.id;
    expect(res.body).toMatchObject({
      code: `${tag}-NEW`,
      active: true,
      address: null,
      setting: { travelBufferMinutes: 30, invoiceDueDays: 10 },
    });
    const log = await prisma.auditLog.findFirst({
      where: { entity: 'branches', entityId: newId, action: 'create' },
    });
    expect(log).toMatchObject({ userId: ids.hq, branchId: newId });
  });

  it('代碼格式錯誤或重複', async () => {
    await http()
      .post('/branches')
      .set(as(ids.hq))
      .send({ code: 'tpe 01', name: 'x', county: 'x' })
      .expect(400);
    const dup = await http()
      .post('/branches')
      .set(as(ids.hq))
      .send({ code: `${tag}-NEW`, name: 'x', county: 'x' })
      .expect(409);
    expect(dup.body.code).toBe('DUPLICATE');
  });

  it('設定的值超出範圍 → 400', async () => {
    await http()
      .post('/branches')
      .set(as(ids.hq))
      .send({ code: `${tag}-X`, name: 'x', county: 'x', setting: { travelBufferMinutes: -1 } })
      .expect(400);
  });

  it('分校主任不能新增或修改分校', async () => {
    await http()
      .post('/branches')
      .set(as(ids.manager))
      .send({ code: `${tag}-M`, name: 'x', county: 'x' })
      .expect(403);
    await http().patch(`/branches/${ids.tpe}`).set(as(ids.manager)).send({ name: 'x' }).expect(403);
  });

  it('修改分校資料；代碼不可修改', async () => {
    const res = await http()
      .patch(`/branches/${newId}`)
      .set(as(ids.hq))
      .send({ name: '新北分校', phone: '02-1234-5678' })
      .expect(200);
    expect(res.body).toMatchObject({ name: '新北分校', phone: '02-1234-5678' });
    await http().patch(`/branches/${newId}`).set(as(ids.hq)).send({ code: 'NEW' }).expect(400);
  });

  it('停用的分校無法再被選為操作分校，也不出現在我的分校', async () => {
    await http().get('/branches/current').set(as(ids.hq, newId)).expect(200);
    const res = await http().delete(`/branches/${newId}`).set(as(ids.hq)).expect(200);
    expect(res.body.active).toBe(false);
    await http().get('/branches/current').set(as(ids.hq, newId)).expect(403);
    const mine = await http().get('/me/branches').set(as(ids.hq)).expect(200);
    expect(mine.body.map((b: { id: string }) => b.id)).not.toContain(newId);
    const log = await prisma.auditLog.findFirst({
      where: { entity: 'branches', entityId: newId, action: 'deactivate' },
    });
    expect(log).not.toBeNull();
  });

  it('可重新啟用', async () => {
    await http().patch(`/branches/${newId}`).set(as(ids.hq)).send({ active: true }).expect(200);
    await http().get('/branches/current').set(as(ids.hq, newId)).expect(200);
  });

  it('停用自己分校後，分校人員也無法進入', async () => {
    await http().get('/branches/current').set(as(ids.staff, ids.tpe)).expect(200);
    await http().delete(`/branches/${ids.tpe}`).set(as(ids.hq)).expect(200);
    await http().get('/branches/current').set(as(ids.staff, ids.tpe)).expect(403);
    await http().patch(`/branches/${ids.tpe}`).set(as(ids.hq)).send({ active: true }).expect(200);
  });

  it('找不到 → 404', async () => {
    await http().get('/branches/00000000-0000-0000-0000-000000000000').set(as(ids.hq)).expect(404);
  });
});

describe('分校設定', () => {
  it('分校主任可修改自己分校的設定，並寫入稽核日誌', async () => {
    const res = await http()
      .patch('/branches/current/setting')
      .set(as(ids.manager, ids.tpe))
      .send({ travelBufferMinutes: 45 })
      .expect(200);
    expect(res.body).toEqual({ travelBufferMinutes: 45, invoiceDueDays: 7 });
    const current = await http().get('/branches/current').set(as(ids.staff, ids.tpe)).expect(200);
    expect(current.body).toMatchObject({ travelBufferMinutes: 45, invoiceDueDays: 7 });
    const log = await prisma.auditLog.findFirst({
      where: { entity: 'branch_settings', entityId: ids.tpe },
    });
    expect(log).toMatchObject({ userId: ids.manager, branchId: ids.tpe });
  });

  it('行政人員不能修改分校設定', async () => {
    await http()
      .patch('/branches/current/setting')
      .set(as(ids.staff, ids.tpe))
      .send({ travelBufferMinutes: 10 })
      .expect(403);
  });

  it('總部可修改任一分校的設定', async () => {
    await http()
      .patch('/branches/current/setting')
      .set(as(ids.hq, ids.tpe))
      .send({ invoiceDueDays: 14 })
      .expect(200);
    const res = await http().get(`/branches/${ids.tpe}`).set(as(ids.hq)).expect(200);
    expect(res.body.setting).toEqual({ travelBufferMinutes: 45, invoiceDueDays: 14 });
  });
});
