/**
 * 組織（品牌、區域、縣市區、團隊）的端對端測試。
 * 測試資料使用隨機名稱建立，測試結束時刪除。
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
const tag = `O${Date.now() % 1e8}`;
let app: INestApplication;
const ids = {} as Record<
  'branch' | 'hq' | 'staff' | 'leader' | 'teacherA' | 'teacherB' | 'region' | 'area',
  string
>;

const as = (userId: string, extra: Record<string, string> = {}) => ({
  [DEV_USER_HEADER]: userId,
  ...extra,
});
const http = () => request(app.getHttpServer());

beforeAll(async () => {
  const user = (name: string) =>
    prisma.user.create({ data: { email: `${tag}-${name}@example.com`, name } });
  ids.branch = (
    await prisma.branch.create({ data: { code: `${tag}-B`, name: 'B', county: '臺中市' } })
  ).id;
  ids.hq = (await user('hq')).id;
  ids.staff = (await user('staff')).id;
  ids.leader = (await user('leader')).id;
  await prisma.userBranchRole.createMany({
    data: [
      { userId: ids.hq, branchId: null, role: 'HQ_ADMIN' },
      { userId: ids.staff, branchId: ids.branch, role: 'STAFF' },
    ],
  });
  ids.teacherA = (await prisma.teacher.create({ data: { name: `${tag}甲` } })).id;
  ids.teacherB = (await prisma.teacher.create({ data: { name: `${tag}乙` } })).id;
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app?.close();
  const userIds = [ids.hq, ids.staff, ids.leader];
  const teams = await prisma.team.findMany({
    where: { name: { startsWith: tag } },
    select: { id: true },
  });
  await prisma.teamMember.deleteMany({ where: { teamId: { in: teams.map((t) => t.id) } } });
  await prisma.team.deleteMany({ where: { id: { in: teams.map((t) => t.id) } } });
  await prisma.auditLog.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.userBranchRole.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.branchSetting.deleteMany({ where: { branchId: ids.branch } });
  await prisma.branch.deleteMany({ where: { id: ids.branch } });
  await prisma.area.deleteMany({ where: { name: { startsWith: tag } } });
  await prisma.region.deleteMany({ where: { name: { startsWith: tag } } });
  await prisma.brand.deleteMany({ where: { name: { startsWith: tag } } });
  await prisma.teacher.deleteMany({ where: { id: { in: [ids.teacherA, ids.teacherB] } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

describe('品牌、區域、縣市區', () => {
  let brandId: string;

  it('總部可新增與修改；名稱重複 → 409', async () => {
    brandId = (
      await http()
        .post('/brands')
        .set(as(ids.hq))
        .send({ name: `${tag}逸學` })
        .expect(201)
    ).body.id;
    await http()
      .post('/brands')
      .set(as(ids.hq))
      .send({ name: `${tag}逸學` })
      .expect(409);
    const res = await http()
      .patch(`/brands/${brandId}`)
      .set(as(ids.hq))
      .send({ active: false })
      .expect(200);
    expect(res.body.active).toBe(false);

    ids.region = (
      await http()
        .post('/regions')
        .set(as(ids.hq))
        .send({ name: `${tag}中部`, sortOrder: 2 })
        .expect(201)
    ).body.id;
    ids.area = (
      await http()
        .post('/areas')
        .set(as(ids.hq))
        .send({ regionId: ids.region, name: `${tag}台中` })
        .expect(201)
    ).body.id;
  });

  it('非總部不能新增；登入者都能看列表（區域內含縣市區）', async () => {
    await http()
      .post('/brands')
      .set(as(ids.staff))
      .send({ name: `${tag}X` })
      .expect(403);
    const res = await http().get('/regions').set(as(ids.staff)).expect(200);
    const region = res.body.find((r: { id: string }) => r.id === ids.region);
    expect(region.areas.map((a: { id: string }) => a.id)).toEqual([ids.area]);
  });

  it('不存在的區域 → 422', async () => {
    await http()
      .post('/areas')
      .set(as(ids.hq))
      .send({ regionId: crypto.randomUUID(), name: `${tag}無` })
      .expect(422);
  });

  it('分校可設定品牌、縣市區、聯絡信箱、班主任 LINE ID', async () => {
    const res = await http()
      .patch(`/branches/${ids.branch}`)
      .set(as(ids.hq))
      .send({ brandId, areaId: ids.area, email: 'b@example.com', lineId: 'line-b' })
      .expect(200);
    expect(res.body).toMatchObject({
      brand: { id: brandId, name: `${tag}逸學` },
      area: { id: ids.area, name: `${tag}台中`, regionId: ids.region, regionName: `${tag}中部` },
      email: 'b@example.com',
      lineId: 'line-b',
    });
  });
});

describe('團隊', () => {
  let teamId: string;
  let otherTeamId: string;

  it('總部建立團隊：名稱預設為區域＋學制＋學科，負責人自動取得 TEAM_LEADER 角色', async () => {
    const res = await http()
      .post('/teams')
      .set(as(ids.hq))
      .send({ regionId: ids.region, schoolLevel: 'JUNIOR', subject: '數學', leaderId: ids.leader })
      .expect(201);
    teamId = res.body.id;
    expect(res.body).toMatchObject({
      name: `${tag}中部國中數學`,
      leader: { id: ids.leader },
      memberCount: 0,
    });
    const roles = await prisma.userBranchRole.findMany({ where: { userId: ids.leader } });
    expect(roles.map((r) => [r.role, r.branchId])).toEqual([['TEAM_LEADER', null]]);

    otherTeamId = (
      await http()
        .post('/teams')
        .set(as(ids.hq))
        .send({
          regionId: ids.region,
          schoolLevel: 'JUNIOR',
          subject: '英文',
          name: `${tag}英文團隊`,
          leaderId: ids.leader,
        })
        .expect(201)
    ).body.id;
    // 已有角色時不重複加
    expect(await prisma.userBranchRole.count({ where: { userId: ids.leader } })).toBe(1);
  });

  it('同一區域、學制、學科重複 → 409', async () => {
    await http()
      .post('/teams')
      .set(as(ids.hq))
      .send({ regionId: ids.region, schoolLevel: 'JUNIOR', subject: '數學', name: `${tag}重複` })
      .expect(409);
  });

  it('老師一個主要團隊；把另一個團隊設為主要時，原本的改為兼任', async () => {
    await http()
      .put(`/teams/${teamId}/members/${ids.teacherA}`)
      .set(as(ids.hq))
      .send({})
      .expect(200);
    await http()
      .put(`/teams/${teamId}/members/${ids.teacherB}`)
      .set(as(ids.hq))
      .send({})
      .expect(200);
    const res = await http()
      .put(`/teams/${otherTeamId}/members/${ids.teacherA}`)
      .set(as(ids.hq))
      .send({ isPrimary: true })
      .expect(200);
    expect(res.body.members).toEqual([
      expect.objectContaining({ teacherId: ids.teacherA, isPrimary: true }),
    ]);
    const math = await http().get(`/teams/${teamId}`).set(as(ids.hq)).expect(200);
    expect(
      math.body.members.map((m: { teacherId: string; isPrimary: boolean }) => [
        m.teacherId,
        m.isPrimary,
      ]),
    ).toEqual([
      [ids.teacherB, true],
      [ids.teacherA, false],
    ]);
  });

  it('兼任：加入時 isPrimary=false 不影響原本的主要團隊', async () => {
    await http()
      .put(`/teams/${otherTeamId}/members/${ids.teacherB}`)
      .set(as(ids.hq))
      .send({ isPrimary: false })
      .expect(200);
    const primary = await prisma.teamMember.findMany({
      where: { teacherId: ids.teacherB, isPrimary: true },
    });
    expect(primary.map((m) => m.teamId)).toEqual([teamId]);
  });

  it('移除成員；不在團隊 → 404', async () => {
    const res = await http()
      .delete(`/teams/${otherTeamId}/members/${ids.teacherB}`)
      .set(as(ids.hq))
      .expect(200);
    expect(res.body.memberCount).toBe(1);
    await http()
      .delete(`/teams/${otherTeamId}/members/${ids.teacherB}`)
      .set(as(ids.hq))
      .expect(404);
  });

  it('負責人：我的團隊、目前團隊；其他人不能進入', async () => {
    const mine = await http().get('/me/teams').set(as(ids.leader)).expect(200);
    expect(mine.body.map((t: { id: string }) => t.id).sort()).toEqual([teamId, otherTeamId].sort());
    const current = await http()
      .get('/teams/current')
      .set(as(ids.leader, { 'x-team-id': teamId }))
      .expect(200);
    expect(current.body.members).toHaveLength(2);
    await http()
      .get('/teams/current')
      .set(as(ids.staff, { 'x-team-id': teamId }))
      .expect(403);
    await http().get(`/teams/${teamId}`).set(as(ids.leader)).expect(403);
  });

  it('列表可依區域篩選；停用的團隊預設不列出', async () => {
    await http().patch(`/teams/${otherTeamId}`).set(as(ids.hq)).send({ active: false }).expect(200);
    const res = await http()
      .get('/teams')
      .query({ regionId: ids.region })
      .set(as(ids.staff))
      .expect(200);
    expect(res.body.map((t: { id: string }) => t.id)).toEqual([teamId]);
    const all = await http()
      .get('/teams')
      .query({ regionId: ids.region, active: false })
      .set(as(ids.staff))
      .expect(200);
    expect(all.body).toHaveLength(2);
  });
});
