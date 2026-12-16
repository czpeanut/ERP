/**
 * 稽核日誌的端對端測試：自動帶入使用者／分校／IP、交易語意、查詢 API 的權限與篩選。
 * 測試資料使用隨機代碼建立，測試結束時刪除。
 */
import 'reflect-metadata';
import { Body, Controller, INestApplication, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IsBoolean, IsString } from 'class-validator';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '@erp/db';
import { AppModule } from '../../app.module';
import { BranchScoped, HqOnly } from '../../common/auth/access.decorators';
import { DEV_USER_HEADER } from '../../common/auth/authentication.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit.service';
import { toAuditJson } from './audit.service';

process.env.DEV_AUTH = 'true';

const prisma = createPrismaClient();
const tag = `a${Date.now()}`;
let app: INestApplication;
const ids = {} as Record<'tpe' | 'ntp' | 'hq' | 'manager' | 'ntpManager' | 'staff', string>;

class WriteDto {
  @IsString() entityId!: string;
  @IsBoolean() fail!: boolean;
}

/** 模擬其他模組：在交易中寫入業務資料並記錄稽核日誌。 */
@Controller('audit-test')
class AuditTestController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Post('branch')
  @BranchScoped()
  async branchWrite(@Body() dto: WriteDto) {
    await this.prisma
      .$transaction(async (tx) => {
        await this.audit.record(
          {
            action: 'update',
            entity: `${tag}-things`,
            entityId: dto.entityId,
            before: { n: 1 },
            after: { n: 2, at: new Date('2027-03-02T11:00:00Z'), big: 10n, passwordHash: 'x' },
          },
          tx,
        );
        if (dto.fail) throw new Error('rollback');
      })
      .catch((e: unknown) => {
        if (!dto.fail) throw e;
      });
    return { ok: true };
  }

  @Post('hq')
  @HqOnly()
  async hqWrite(@Body() dto: WriteDto) {
    await this.audit.record({
      action: 'create',
      entity: `${tag}-things`,
      entityId: dto.entityId,
      after: { n: 1 },
      branchId: ids.ntp,
    });
    return { ok: true };
  }
}

const as = (userId: string, branchId?: string) => {
  const h: Record<string, string> = { [DEV_USER_HEADER]: userId };
  if (branchId) h['x-branch-id'] = branchId;
  return h;
};

beforeAll(async () => {
  const branch = (code: string) =>
    prisma.branch.create({ data: { code: `${tag}-${code}`, name: code, county: '臺北市' } });
  const user = (name: string) =>
    prisma.user.create({ data: { email: `${tag}-${name}@example.com`, name } });

  ids.tpe = (await branch('TPE')).id;
  ids.ntp = (await branch('NTP')).id;
  ids.hq = (await user('hq')).id;
  ids.manager = (await user('manager')).id;
  ids.ntpManager = (await user('ntp-manager')).id;
  ids.staff = (await user('staff')).id;
  await prisma.userBranchRole.createMany({
    data: [
      { userId: ids.hq, branchId: null, role: 'HQ_ADMIN' },
      { userId: ids.manager, branchId: ids.tpe, role: 'BRANCH_MANAGER' },
      { userId: ids.ntpManager, branchId: ids.ntp, role: 'BRANCH_MANAGER' },
      { userId: ids.staff, branchId: ids.tpe, role: 'STAFF' },
    ],
  });

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [AuditTestController],
  }).compile();
  app = moduleRef.createNestApplication();
  await app.init();

  const server = app.getHttpServer();
  await request(server)
    .post('/audit-test/branch')
    .set(as(ids.staff, ids.tpe))
    .send({ entityId: 'ok-1', fail: false })
    .expect(201);
  await request(server)
    .post('/audit-test/branch')
    .set(as(ids.staff, ids.tpe))
    .send({ entityId: 'rolled-back', fail: true })
    .expect(201);
  await request(server)
    .post('/audit-test/hq')
    .set(as(ids.hq))
    .send({ entityId: 'hq-1', fail: false })
    .expect(201);
});

afterAll(async () => {
  await app?.close();
  const userIds = Object.values(ids).filter((id) => id !== ids.tpe && id !== ids.ntp);
  await prisma.auditLog.deleteMany({ where: { entity: { startsWith: tag } } });
  await prisma.userBranchRole.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.branch.deleteMany({ where: { code: { startsWith: tag } } });
  await prisma.$disconnect();
});

describe('AuditService.record', () => {
  it('自動帶入使用者、分校、IP', async () => {
    const log = await prisma.auditLog.findFirstOrThrow({
      where: { entity: `${tag}-things`, entityId: 'ok-1' },
    });
    expect(log).toMatchObject({ userId: ids.staff, branchId: ids.tpe, action: 'update' });
    expect(log.ip).toBeTruthy();
    expect(log.before).toEqual({ n: 1 });
  });

  it('Date 轉成 ISO 字串、BigInt 轉成字串、去掉密碼欄位', async () => {
    const log = await prisma.auditLog.findFirstOrThrow({
      where: { entity: `${tag}-things`, entityId: 'ok-1' },
    });
    expect(log.after).toEqual({ n: 2, at: '2027-03-02T11:00:00.000Z', big: '10' });
  });

  it('交易回復時，稽核日誌也一起回復', async () => {
    const count = await prisma.auditLog.count({
      where: { entity: `${tag}-things`, entityId: 'rolled-back' },
    });
    expect(count).toBe(0);
  });

  it('可明確指定分校（總部 API 異動某分校的資料）', async () => {
    const log = await prisma.auditLog.findFirstOrThrow({
      where: { entity: `${tag}-things`, entityId: 'hq-1' },
    });
    expect(log).toMatchObject({ userId: ids.hq, branchId: ids.ntp, action: 'create' });
  });

  it('不在 HTTP 請求中時，使用者與分校為 null', async () => {
    const audit = app.get(AuditService);
    await audit.record({ action: 'create', entity: `${tag}-things`, entityId: 'job-1' });
    const log = await prisma.auditLog.findFirstOrThrow({
      where: { entity: `${tag}-things`, entityId: 'job-1' },
    });
    expect(log).toMatchObject({ userId: null, branchId: null, ip: null });
  });

  it('toAuditJson：null 與 undefined 不寫入', () => {
    expect(toAuditJson(undefined)).toBeUndefined();
    expect(toAuditJson(null)).toBeUndefined();
  });
});

describe('GET /audit-logs', () => {
  const get = (path: string, headers: Record<string, string>) =>
    request(app.getHttpServer()).get(path).set(headers);
  const q = `entity=${tag}-things`;

  it('分校主任只看到自己分校的紀錄，含操作者姓名', async () => {
    const res = await get(`/audit-logs?${q}`, as(ids.manager, ids.tpe)).expect(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items[0]).toMatchObject({
      entityId: 'ok-1',
      userId: ids.staff,
      userName: 'staff',
      branchId: ids.tpe,
    });
    expect(typeof res.body.items[0].id).toBe('string');

    const ntp = await get(`/audit-logs?${q}`, as(ids.ntpManager, ids.ntp)).expect(200);
    expect(ntp.body.items.map((i: { entityId: string }) => i.entityId)).toEqual(['hq-1']);
  });

  it('行政人員不能看稽核日誌；不能看其他分校', async () => {
    await get(`/audit-logs?${q}`, as(ids.staff, ids.tpe)).expect(403);
    await get(`/audit-logs?${q}`, as(ids.manager, ids.ntp)).expect(403);
  });

  it('可依日期篩選（台北日期）', async () => {
    const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
    const hit = await get(`/audit-logs?${q}&from=${today}&to=${today}`, as(ids.manager, ids.tpe));
    expect(hit.body.total).toBe(1);
    const miss = await get(`/audit-logs?${q}&to=2000-01-01`, as(ids.manager, ids.tpe));
    expect(miss.body.total).toBe(0);
  });

  it('日期格式錯誤 → 400', async () => {
    await get(`/audit-logs?from=2027/03/01`, as(ids.manager, ids.tpe)).expect(400);
  });

  it('總部看全部分校，可依分校與實體 ID 篩選', async () => {
    const all = await get(`/audit-logs/all?${q}`, as(ids.hq)).expect(200);
    expect(all.body.items.map((i: { entityId: string }) => i.entityId).sort()).toEqual([
      'hq-1',
      'job-1',
      'ok-1',
    ]);
    const ntp = await get(`/audit-logs/all?${q}&branchId=${ids.ntp}`, as(ids.hq)).expect(200);
    expect(ntp.body.total).toBe(1);
    const one = await get(`/audit-logs/all?${q}&entityId=ok-1`, as(ids.hq)).expect(200);
    expect(one.body.total).toBe(1);
  });

  it('分校主任不能用總部 API', async () => {
    await get(`/audit-logs/all`, as(ids.manager)).expect(403);
  });
});
