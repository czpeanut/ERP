/**
 * GET /sessions（課表查詢）的端對端測試，含 500 堂課的效能測試。
 * 測試資料以隨機代碼建立，afterAll 刪除。
 */
import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '@erp/db';
import { AppModule } from '../../app.module';
import { DEV_USER_HEADER } from '../../common/auth/authentication.service';

process.env.DEV_AUTH = 'true';

const prisma = createPrismaClient();
const tag = `a2t${Date.now()}`;
let app: INestApplication;
const ids = {} as Record<
  | 'tpe'
  | 'ntp'
  | 'hq'
  | 'staff'
  | 'teacherUser'
  | 'course'
  | 'tpeClass'
  | 'ntpClass'
  | 'bulkClass'
  | 'room'
  | 'wang'
  | 'tpeSession'
  | 'ntpSession'
  | 'cancelled',
  string
>;
const bulkTeacherIds: string[] = [];

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+08:00`);

beforeAll(async () => {
  const branch = (code: string) =>
    prisma.branch.create({ data: { code: `${tag}-${code}`, name: code, county: '臺北市' } });
  const user = (name: string) =>
    prisma.user.create({ data: { email: `${tag}-${name}@example.com`, name } });

  ids.tpe = (await branch('TPE')).id;
  ids.ntp = (await branch('NTP')).id;
  ids.hq = (await user('hq')).id;
  ids.staff = (await user('staff')).id;
  ids.teacherUser = (await user('teacher')).id;
  await prisma.userBranchRole.createMany({
    data: [
      { userId: ids.hq, branchId: null, role: 'HQ_ADMIN' },
      { userId: ids.staff, branchId: ids.tpe, role: 'STAFF' },
      { userId: ids.teacherUser, branchId: ids.tpe, role: 'TEACHER' },
    ],
  });
  ids.course = (
    await prisma.course.create({ data: { code: `${tag}-MATH`, name: '數學', subject: '數學' } })
  ).id;
  const klass = (branchId: string, code: string) =>
    prisma.class.create({
      data: {
        branchId,
        courseId: ids.course,
        code,
        name: code,
        termStart: d('2031-03-01'),
        termEnd: d('2031-06-30'),
        totalSessions: 20,
        capacity: 20,
        status: 'OPEN',
      },
    });
  ids.tpeClass = (await klass(ids.tpe, 'A')).id;
  ids.ntpClass = (await klass(ids.ntp, 'B')).id;
  ids.bulkClass = (await klass(ids.tpe, 'BULK')).id;
  ids.room = (
    await prisma.classroom.create({ data: { branchId: ids.tpe, name: 'A101', capacity: 20 } })
  ).id;
  ids.wang = (
    await prisma.teacher.create({ data: { name: `${tag} 王老師`, userId: ids.teacherUser } })
  ).id;

  const session = (data: {
    classId: string;
    branchId: string;
    seq: number;
    start: Date;
    end: Date;
    classroomId?: string;
    status?: 'CANCELLED';
  }) =>
    prisma.session.create({
      data: {
        classId: data.classId,
        branchId: data.branchId,
        seq: data.seq,
        teacherId: ids.wang,
        classroomId: data.classroomId ?? null,
        startsAt: data.start,
        endsAt: data.end,
        status: data.status ?? 'SCHEDULED',
      },
    });
  ids.tpeSession = (
    await session({
      classId: ids.tpeClass,
      branchId: ids.tpe,
      seq: 1,
      start: at('2031-03-04', '19:00'),
      end: at('2031-03-04', '21:00'),
      classroomId: ids.room,
    })
  ).id;
  ids.ntpSession = (
    await session({
      classId: ids.ntpClass,
      branchId: ids.ntp,
      seq: 1,
      start: at('2031-03-05', '19:00'),
      end: at('2031-03-05', '21:00'),
    })
  ).id;
  ids.cancelled = (
    await session({
      classId: ids.ntpClass,
      branchId: ids.ntp,
      seq: 2,
      start: at('2031-03-06', '19:00'),
      end: at('2031-03-06', '21:00'),
      status: 'CANCELLED',
    })
  ).id;

  // 效能測試資料：台北分校 2031 年 4 月，25 位老師 × 20 天 = 500 堂
  for (let t = 0; t < 25; t++) {
    bulkTeacherIds.push((await prisma.teacher.create({ data: { name: `${tag} 老師${t}` } })).id);
  }
  await prisma.session.createMany({
    data: Array.from({ length: 500 }, (_, i) => {
      const day = String(Math.floor(i / 25) + 1).padStart(2, '0');
      return {
        classId: ids.bulkClass,
        branchId: ids.tpe,
        seq: i + 1,
        teacherId: bulkTeacherIds[i % 25]!,
        startsAt: at(`2031-04-${day}`, '14:00'),
        endsAt: at(`2031-04-${day}`, '16:00'),
      };
    }),
  });

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app?.close();
  const teacherIds = [ids.wang, ...bulkTeacherIds];
  await prisma.session.deleteMany({ where: { teacherId: { in: teacherIds } } });
  await prisma.teacher.deleteMany({ where: { id: { in: teacherIds } } });
  await prisma.class.deleteMany({ where: { courseId: ids.course } });
  await prisma.classroom.deleteMany({ where: { branchId: ids.tpe } });
  await prisma.course.deleteMany({ where: { id: ids.course } });
  const userIds = [ids.hq, ids.staff, ids.teacherUser];
  await prisma.userBranchRole.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.branch.deleteMany({ where: { code: { startsWith: tag } } });
  await prisma.$disconnect();
});

const get = (userId: string, query: Record<string, string>, branchId = ids.tpe) =>
  request(app.getHttpServer())
    .get('/sessions')
    .query(query)
    .set({ [DEV_USER_HEADER]: userId, 'x-branch-id': branchId });
const march = { from: '2031-03-01', to: '2031-03-31' };

describe('GET /sessions', () => {
  it('行政查老師課表：本分校顯示細節，其他分校只顯示忙碌；取消的其他分校課堂不出現', async () => {
    const res = await get(ids.staff, { ...march, teacherId: ids.wang }).expect(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0]).toMatchObject({
      busy: false,
      id: ids.tpeSession,
      branchId: ids.tpe,
      classId: ids.tpeClass,
      classCode: 'A',
      className: 'A',
      seq: 1,
      classroomId: ids.room,
      classroomName: 'A101',
      teacher: { id: ids.wang, name: `${tag} 王老師` },
      startsAt: at('2031-03-04', '19:00').toISOString(),
      endsAt: at('2031-03-04', '21:00').toISOString(),
      status: 'SCHEDULED',
    });
    expect(res.body[1]).toEqual({
      busy: true,
      id: null,
      branchId: ids.ntp,
      classId: null,
      classCode: null,
      className: null,
      seq: null,
      teacher: { id: ids.wang, name: `${tag} 王老師` },
      classroomId: null,
      classroomName: null,
      startsAt: at('2031-03-05', '19:00').toISOString(),
      endsAt: at('2031-03-05', '21:00').toISOString(),
      status: null,
      isMakeup: null,
      cancelReason: null,
    });
    const withCancelled = await get(ids.staff, {
      ...march,
      teacherId: ids.wang,
      includeCancelled: 'true',
    }).expect(200);
    expect(withCancelled.body).toHaveLength(2);
  });

  it('老師本人與總部看得到其他分校的細節', async () => {
    for (const userId of [ids.teacherUser, ids.hq]) {
      const res = await get(userId, {
        ...march,
        teacherId: ids.wang,
        includeCancelled: 'true',
      }).expect(200);
      expect(
        res.body.map((e: { busy: boolean; id: string; className: string }) => [
          e.busy,
          e.id,
          e.className,
        ]),
      ).toEqual([
        [false, ids.tpeSession, 'A'],
        [false, ids.ntpSession, 'B'],
        [false, ids.cancelled, 'B'],
      ]);
    }
  });

  it('教室與班級只查目前分校', async () => {
    const room = await get(ids.staff, { ...march, classroomId: ids.room }).expect(200);
    expect(room.body.map((e: { id: string }) => e.id)).toEqual([ids.tpeSession]);
    // 其他分校的班級：查不到任何課堂
    const other = await get(ids.staff, { ...march, classId: ids.ntpClass }).expect(200);
    expect(other.body).toEqual([]);
    // 老師 + 班級：限目前分校
    const both = await get(ids.hq, { ...march, teacherId: ids.wang, classId: ids.ntpClass });
    expect(both.body).toEqual([]);
  });

  it('依台北日期篩選（含兩端）', async () => {
    const res = await get(ids.staff, {
      from: '2031-03-04',
      to: '2031-03-04',
      teacherId: ids.wang,
    }).expect(200);
    expect(res.body.map((e: { id: string }) => e.id)).toEqual([ids.tpeSession]);
  });

  it('查詢期間驗證', async () => {
    await get(ids.staff, { from: '2031-03-31', to: '2031-03-01' }).expect(400);
    await get(ids.staff, { from: '2031-01-01', to: '2031-12-31' }).expect(400);
    await get(ids.staff, { from: '2031-03-01' }).expect(400);
  });

  it('效能：單一分校一個月 500 堂課 < 300 ms', async () => {
    const q = { from: '2031-04-01', to: '2031-04-30' };
    await get(ids.staff, q).expect(200); // 預熱
    const started = performance.now();
    const res = await get(ids.staff, q).expect(200);
    const elapsed = performance.now() - started;
    expect(res.body).toHaveLength(500);
    expect(elapsed).toBeLessThan(300);
  });
});
