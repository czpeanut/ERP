/**
 * core 匯出給其他模組使用的查詢方法（#41、#44）。
 * 以 Nest 容器取得 service，並在交易內呼叫確認可傳入 tx。
 */
import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '@erp/db';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { BranchesService } from './branches.service';
import { ClassesService } from './classes.service';
import { ClassroomsService } from './classrooms.service';
import { EnrollmentsService } from './enrollments.service';

const prisma = createPrismaClient();
const tag = `x${Date.now()}`;
let app: INestApplication;
const ids = {} as Record<
  'tpe' | 'ntp' | 'bare' | 'course' | 'room' | 'tpeClass' | 'ntpClass' | 's1' | 's2' | 's3',
  string
>;

beforeAll(async () => {
  ids.tpe = (
    await prisma.branch.create({
      data: {
        code: `${tag}-TPE`,
        name: '台北',
        county: '臺北市',
        address: '台北市某路 1 號',
        phone: '02-1234-5678',
        setting: { create: { travelBufferMinutes: 45, invoiceDueDays: 10 } },
      },
    })
  ).id;
  ids.ntp = (
    await prisma.branch.create({
      data: {
        code: `${tag}-NTP`,
        name: '新北',
        county: '新北市',
        setting: { create: { travelBufferMinutes: 20 } },
      },
    })
  ).id;
  // 沒有 BranchSetting 的分校
  ids.bare = (
    await prisma.branch.create({ data: { code: `${tag}-BARE`, name: 'bare', county: '臺北市' } })
  ).id;
  ids.course = (
    await prisma.course.create({ data: { code: `${tag}-C`, name: 'c', subject: 's' } })
  ).id;
  ids.room = (
    await prisma.classroom.create({ data: { branchId: ids.tpe, name: 'A101', capacity: 20 } })
  ).id;
  const klass = (branchId: string, code: string) =>
    prisma.class.create({
      data: {
        branchId,
        courseId: ids.course,
        code,
        name: `${code} 班`,
        termStart: new Date('2027-02-01T00:00:00Z'),
        termEnd: new Date('2027-05-01T00:00:00Z'),
        totalSessions: 12,
        capacity: 20,
        status: 'OPEN',
      },
    });
  ids.tpeClass = (await klass(ids.tpe, 'TPE-A')).id;
  ids.ntpClass = (await klass(ids.ntp, 'NTP-A')).id;
  const student = (n: string) => prisma.student.create({ data: { code: `${tag}-${n}`, name: n } });
  ids.s1 = (await student('s1')).id;
  ids.s2 = (await student('s2')).id;
  ids.s3 = (await student('s3')).id;
  await prisma.enrollment.createMany({
    data: [
      { studentId: ids.s1, classId: ids.tpeClass, branchId: ids.tpe, startSessionSeq: 1 },
      { studentId: ids.s2, classId: ids.tpeClass, branchId: ids.tpe, startSessionSeq: 4 },
      // 休學不算在讀
      { studentId: ids.s3, classId: ids.tpeClass, branchId: ids.tpe, status: 'SUSPENDED' },
      { studentId: ids.s1, classId: ids.ntpClass, branchId: ids.ntp, startSessionSeq: 2 },
    ],
  });

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app?.close();
  const branchIds = [ids.tpe, ids.ntp, ids.bare];
  await prisma.enrollment.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.student.deleteMany({ where: { id: { in: [ids.s1, ids.s2, ids.s3] } } });
  await prisma.class.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.classroom.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.course.deleteMany({ where: { id: ids.course } });
  await prisma.branchSetting.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.branch.deleteMany({ where: { id: { in: branchIds } } });
  await prisma.$disconnect();
});

/** 在交易內執行，確認方法接受 tx。 */
const inTx = <T>(
  fn: (tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0]) => Promise<T>,
) => app.get(PrismaService).$transaction(fn);

describe('BranchesService（#41、#44）', () => {
  it('findInfo：分校資料與設定，可在交易內使用', async () => {
    const svc = app.get(BranchesService);
    const info = await inTx((tx) => svc.findInfo(ids.tpe, tx));
    expect(info).toEqual({
      id: ids.tpe,
      code: `${tag}-TPE`,
      name: '台北',
      address: '台北市某路 1 號',
      phone: '02-1234-5678',
      active: true,
      invoiceDueDays: 10,
      travelBufferMinutes: 45,
    });
  });

  it('findInfo：沒有 BranchSetting 時用預設值（7 天、30 分鐘）；不存在 → 404', async () => {
    const svc = app.get(BranchesService);
    await expect(svc.findInfo(ids.bare)).resolves.toMatchObject({
      invoiceDueDays: 7,
      travelBufferMinutes: 30,
    });
    await expect(svc.findInfo('00000000-0000-0000-0000-000000000000')).rejects.toMatchObject({
      status: 404,
    });
  });

  it('travelBufferMinutes：一次查多個分校，不存在的分校不出現', async () => {
    const svc = app.get(BranchesService);
    const map = await inTx((tx) =>
      svc.travelBufferMinutes([ids.tpe, ids.ntp, ids.bare, ids.tpe, 'nope'], tx),
    );
    expect(Object.fromEntries(map)).toEqual({ [ids.tpe]: 45, [ids.ntp]: 20, [ids.bare]: 30 });
    expect((await svc.travelBufferMinutes([])).size).toBe(0);
  });
});

describe('ClassroomsService（#44）', () => {
  it('findInBranch：屬於該分校才回傳，否則 404', async () => {
    const svc = app.get(ClassroomsService);
    await expect(inTx((tx) => svc.findInBranch(ids.tpe, ids.room, tx))).resolves.toEqual({
      id: ids.room,
      branchId: ids.tpe,
      name: 'A101',
      capacity: 20,
      active: true,
    });
    await expect(svc.findInBranch(ids.ntp, ids.room)).rejects.toMatchObject({ status: 404 });
  });

  it('namesByIds：可限定分校', async () => {
    const svc = app.get(ClassroomsService);
    expect(Object.fromEntries(await svc.namesByIds([ids.room]))).toEqual({ [ids.room]: 'A101' });
    expect((await svc.namesByIds([ids.room], { branchId: ids.ntp })).size).toBe(0);
  });
});

describe('ClassesService.namesByIds（課表用）', () => {
  it('回傳代碼與名稱，可限定分校', async () => {
    const svc = app.get(ClassesService);
    const all = await inTx((tx) => svc.namesByIds([ids.tpeClass, ids.ntpClass], { db: tx }));
    expect(all.get(ids.tpeClass)).toEqual({ code: 'TPE-A', name: 'TPE-A 班' });
    expect(all.size).toBe(2);
    const tpeOnly = await svc.namesByIds([ids.tpeClass, ids.ntpClass], { branchId: ids.tpe });
    expect([...tpeOnly.keys()]).toEqual([ids.tpeClass]);
  });
});

describe('EnrollmentsService（#44）', () => {
  it('activeEnrollmentsOfClass：只算 ACTIVE，以分校過濾', async () => {
    const svc = app.get(EnrollmentsService);
    const rows = await inTx((tx) => svc.activeEnrollmentsOfClass(ids.tpe, ids.tpeClass, tx));
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining([
        { studentId: ids.s1, startSessionSeq: 1 },
        { studentId: ids.s2, startSessionSeq: 4 },
      ]),
    );
    expect(await svc.activeEnrollmentsOfClass(ids.ntp, ids.tpeClass)).toEqual([]);
  });

  it('activeEnrollmentsOfStudents：跨分校', async () => {
    const svc = app.get(EnrollmentsService);
    const rows = await inTx((tx) => svc.activeEnrollmentsOfStudents([ids.s1, ids.s3], tx));
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining([
        { studentId: ids.s1, classId: ids.tpeClass, branchId: ids.tpe, startSessionSeq: 1 },
        { studentId: ids.s1, classId: ids.ntpClass, branchId: ids.ntp, startSessionSeq: 2 },
      ]),
    );
    expect(await svc.activeEnrollmentsOfStudents([])).toEqual([]);
  });
});
