/**
 * 權限守衛的端對端測試：真的啟動 Nest app，連線到 DATABASE_URL 的資料庫。
 * 測試資料使用隨機代碼建立，測試結束時刪除。
 */
import 'reflect-metadata';
import { Controller, Get, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '@erp/db';
import { AppModule } from '../src/app.module';
import { findRoutesWithoutAccess } from '../src/common/auth/access-declaration.check';
import { BranchScoped, CurrentTeam, TeamScoped } from '../src/common/auth/access.decorators';
import { DEV_USER_HEADER } from '../src/common/auth/authentication.service';

process.env.DEV_AUTH = 'true';

const prisma = createPrismaClient();
const tag = `t${Date.now()}`;
let app: INestApplication;
const ids = {} as Record<
  | 'tpe'
  | 'ntp'
  | 'inactive'
  | 'hq'
  | 'manager'
  | 'teacher'
  | 'nobody'
  | 'region'
  | 'leader'
  | 'otherLeader'
  | 'regionId'
  | 'team'
  | 'otherTeam'
  | 'inactiveTeam',
  string
>;

@Controller('test-only')
class ManagerOnlyController {
  @Get()
  @BranchScoped('BRANCH_MANAGER')
  ok() {
    return { ok: true };
  }
}

@Controller('test-only-team')
class TeamOnlyController {
  @Get()
  @TeamScoped()
  ok(@CurrentTeam() teamId: string) {
    return { teamId };
  }
}

beforeAll(async () => {
  const branch = (code: string, active = true) =>
    prisma.branch.create({
      data: { code: `${tag}-${code}`, name: code, county: '臺北市', active },
    });
  const user = (name: string) =>
    prisma.user.create({ data: { email: `${tag}-${name}@example.com`, name } });

  ids.tpe = (await branch('TPE')).id;
  ids.ntp = (await branch('NTP')).id;
  ids.inactive = (await branch('OLD', false)).id;
  ids.hq = (await user('hq')).id;
  ids.manager = (await user('manager')).id;
  ids.teacher = (await user('teacher')).id;
  ids.nobody = (await user('nobody')).id;
  ids.region = (await user('region')).id;
  ids.leader = (await user('leader')).id;
  ids.otherLeader = (await user('other-leader')).id;
  await prisma.userBranchRole.createMany({
    data: [
      { userId: ids.hq, branchId: null, role: 'HQ_ADMIN' },
      { userId: ids.manager, branchId: ids.tpe, role: 'BRANCH_MANAGER' },
      { userId: ids.teacher, branchId: ids.tpe, role: 'TEACHER' },
      { userId: ids.region, branchId: ids.tpe, role: 'REGION_MANAGER' },
      { userId: ids.region, branchId: ids.ntp, role: 'REGION_MANAGER' },
      { userId: ids.leader, branchId: null, role: 'TEAM_LEADER' },
      { userId: ids.otherLeader, branchId: null, role: 'TEAM_LEADER' },
    ],
  });
  ids.regionId = (await prisma.region.create({ data: { name: `${tag}-中部` } })).id;
  const team = (subject: string, leaderId: string, active = true) =>
    prisma.team.create({
      data: {
        regionId: ids.regionId,
        schoolLevel: 'JUNIOR',
        subject,
        name: subject,
        leaderId,
        active,
      },
    });
  ids.team = (await team('數學', ids.leader)).id;
  ids.otherTeam = (await team('英文', ids.otherLeader)).id;
  ids.inactiveTeam = (await team('自然', ids.leader, false)).id;

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [ManagerOnlyController, TeamOnlyController],
  }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app?.close();
  const userIds = [
    ids.hq,
    ids.manager,
    ids.teacher,
    ids.nobody,
    ids.region,
    ids.leader,
    ids.otherLeader,
  ];
  await prisma.team.deleteMany({ where: { regionId: ids.regionId } });
  await prisma.region.deleteMany({ where: { id: ids.regionId } });
  await prisma.userBranchRole.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.branch.deleteMany({ where: { code: { startsWith: tag } } });
  await prisma.$disconnect();
});

const as = (userId: string, branchId?: string) => {
  const h: Record<string, string> = { [DEV_USER_HEADER]: userId };
  if (branchId) h['x-branch-id'] = branchId;
  return h;
};

describe('存取規則', () => {
  it('所有路由都宣告了存取規則', () => {
    const missing = findRoutesWithoutAccess(
      app.get(DiscoveryService),
      app.get(MetadataScanner),
      app.get(Reflector),
    );
    expect(missing).toEqual([]);
  });

  it('有路由未宣告存取規則時，應用程式啟動失敗', async () => {
    @Controller('undeclared')
    class UndeclaredController {
      @Get()
      oops() {
        return 'should never be reachable';
      }
    }
    const ref = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [UndeclaredController],
    }).compile();
    const bad = ref.createNestApplication();
    await expect(bad.init()).rejects.toThrow(/UndeclaredController\.oops/);
    await bad.close().catch(() => undefined);
  });

  it('@Public：不需登入', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body).toEqual({ status: 'ok', database: 'ok' });
  });

  it('未登入 → 401', async () => {
    await request(app.getHttpServer()).get('/me/branches').expect(401);
  });

  it('不存在的使用者 → 401', async () => {
    await request(app.getHttpServer()).get('/me/branches').set(as('no-such-user')).expect(401);
  });
});

describe('我的分校', () => {
  it('分校主任只看到自己的分校', async () => {
    const res = await request(app.getHttpServer())
      .get('/me/branches')
      .set(as(ids.manager))
      .expect(200);
    expect(res.body.map((b: { id: string }) => b.id)).toEqual([ids.tpe]);
  });

  it('總部看到所有啟用中的分校', async () => {
    const res = await request(app.getHttpServer()).get('/me/branches').set(as(ids.hq)).expect(200);
    const got = res.body.map((b: { id: string }) => b.id);
    expect(got).toEqual(expect.arrayContaining([ids.tpe, ids.ntp]));
    expect(got).not.toContain(ids.inactive);
  });
});

describe('@BranchScoped', () => {
  const get = (path: string, headers: Record<string, string>) =>
    request(app.getHttpServer()).get(path).set(headers);

  it('缺少 x-branch-id → 403', async () => {
    await get('/branches/current', as(ids.manager)).expect(403);
  });

  it('自己的分校 → 200，回傳該分校', async () => {
    const res = await get('/branches/current', as(ids.manager, ids.tpe)).expect(200);
    expect(res.body.id).toBe(ids.tpe);
  });

  it('其他分校 → 403', async () => {
    await get('/branches/current', as(ids.manager, ids.ntp)).expect(403);
  });

  it('沒有任何分校角色 → 403', async () => {
    await get('/branches/current', as(ids.nobody, ids.tpe)).expect(403);
  });

  it('總部可進入任何啟用中的分校，但不能進入停用分校', async () => {
    await get('/branches/current', as(ids.hq, ids.ntp)).expect(200);
    await get('/branches/current', as(ids.hq, ids.inactive)).expect(403);
  });

  it('指定角色：老師不能使用限分校主任的 API', async () => {
    await get('/test-only', as(ids.manager, ids.tpe)).expect(200);
    await get('/test-only', as(ids.teacher, ids.tpe)).expect(403);
  });
});

describe('區主任', () => {
  it('看得到並可進入被指派的每間分校', async () => {
    const res = await request(app.getHttpServer())
      .get('/me/branches')
      .set(as(ids.region))
      .expect(200);
    expect(res.body.map((b: { id: string }) => b.id).sort()).toEqual([ids.tpe, ids.ntp].sort());
    await request(app.getHttpServer())
      .get('/branches/current')
      .set(as(ids.region, ids.ntp))
      .expect(200);
  });

  it('不是指定角色的 API 不能用', async () => {
    await request(app.getHttpServer()).get('/test-only').set(as(ids.region, ids.tpe)).expect(403);
  });
});

describe('@TeamScoped', () => {
  const get = (userId: string, teamId?: string) => {
    const h = as(userId);
    if (teamId) h['x-team-id'] = teamId;
    return request(app.getHttpServer()).get('/test-only-team').set(h);
  };

  it('缺少 x-team-id → 403', async () => {
    await get(ids.leader).expect(403);
  });

  it('負責人進入自己的團隊 → 200，取得團隊 ID', async () => {
    const res = await get(ids.leader, ids.team).expect(200);
    expect(res.body).toEqual({ teamId: ids.team });
  });

  it('其他團隊的負責人、一般使用者 → 403', async () => {
    await get(ids.otherLeader, ids.team).expect(403);
    await get(ids.manager, ids.team).expect(403);
  });

  it('總部可進入任何啟用中的團隊，停用的團隊誰都不能進入', async () => {
    await get(ids.hq, ids.otherTeam).expect(200);
    await get(ids.hq, ids.inactiveTeam).expect(403);
    await get(ids.leader, ids.inactiveTeam).expect(403);
  });
});

describe('開發用登入', () => {
  it('DEV_AUTH 未開啟時，開發用標頭無效', async () => {
    process.env.DEV_AUTH = 'false';
    try {
      await request(app.getHttpServer()).get('/me/branches').set(as(ids.hq)).expect(401);
    } finally {
      process.env.DEV_AUTH = 'true';
    }
  });
});
