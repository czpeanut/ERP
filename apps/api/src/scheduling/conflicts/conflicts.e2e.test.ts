/**
 * POST /scheduling/check 的端對端測試（連線到 DATABASE_URL 的資料庫）。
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
const tag = `a2c${Date.now()}`;
let app: INestApplication;
const ids = {} as Record<
  | 'tpe'
  | 'ntp'
  | 'hq'
  | 'staff'
  | 'teacherUser'
  | 'course'
  | 'tpeClass'
  | 'tpeClass2'
  | 'ntpClass'
  | 'roomA'
  | 'roomNtp'
  | 'wang'
  | 'retired'
  | 'tpeSession'
  | 'ntpSession',
  string
>;

/** 2031-03-04（星期二），台北時間。 */
const at = (hhmm: string) => `2031-03-04T${hhmm}:00+08:00`;
const iso = (hhmm: string) => new Date(at(hhmm)).toISOString();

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
        termStart: new Date('2031-03-01T00:00:00Z'),
        termEnd: new Date('2031-06-30T00:00:00Z'),
        totalSessions: 12,
        capacity: 20,
        status: 'OPEN',
      },
    });
  ids.tpeClass = (await klass(ids.tpe, 'A')).id;
  ids.tpeClass2 = (await klass(ids.tpe, 'B')).id;
  ids.ntpClass = (await klass(ids.ntp, 'C')).id;
  ids.roomA = (
    await prisma.classroom.create({ data: { branchId: ids.tpe, name: 'A101', capacity: 20 } })
  ).id;
  ids.roomNtp = (
    await prisma.classroom.create({ data: { branchId: ids.ntp, name: '201', capacity: 20 } })
  ).id;

  ids.wang = (
    await prisma.teacher.create({
      data: {
        name: `${tag} 王老師`,
        availabilities: {
          create: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
            weekday,
            startMinute: 8 * 60,
            endMinute: 22 * 60,
            effectiveFrom: new Date('2031-01-01T00:00:00Z'),
          })),
        },
      },
    })
  ).id;
  ids.retired = (
    await prisma.teacher.create({ data: { name: `${tag} 退休老師`, active: false } })
  ).id;

  // 王老師：板橋 16:30–18:40、台北 B 班 13:00–15:00（A101）
  ids.ntpSession = (
    await prisma.session.create({
      data: {
        classId: ids.ntpClass,
        branchId: ids.ntp,
        seq: 1,
        teacherId: ids.wang,
        classroomId: ids.roomNtp,
        startsAt: new Date(at('16:30')),
        endsAt: new Date(at('18:40')),
      },
    })
  ).id;
  ids.tpeSession = (
    await prisma.session.create({
      data: {
        classId: ids.tpeClass2,
        branchId: ids.tpe,
        seq: 1,
        teacherId: ids.wang,
        classroomId: ids.roomA,
        startsAt: new Date(at('13:00')),
        endsAt: new Date(at('15:00')),
      },
    })
  ).id;

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app?.close();
  const teacherIds = [ids.wang, ids.retired];
  await prisma.session.deleteMany({ where: { teacherId: { in: teacherIds } } });
  await prisma.teacherAvailability.deleteMany({ where: { teacherId: { in: teacherIds } } });
  await prisma.teacher.deleteMany({ where: { id: { in: teacherIds } } });
  await prisma.enrollment.deleteMany({ where: { branchId: { in: [ids.tpe, ids.ntp] } } });
  await prisma.student.deleteMany({ where: { code: { startsWith: tag } } });
  await prisma.branchSetting.deleteMany({ where: { branchId: { in: [ids.tpe, ids.ntp] } } });
  await prisma.class.deleteMany({ where: { courseId: ids.course } });
  await prisma.classroom.deleteMany({ where: { branchId: { in: [ids.tpe, ids.ntp] } } });
  await prisma.course.deleteMany({ where: { id: ids.course } });
  const userIds = [ids.hq, ids.staff, ids.teacherUser];
  await prisma.userBranchRole.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.branch.deleteMany({ where: { code: { startsWith: tag } } });
  await prisma.$disconnect();
});

const as = (userId: string, branchId: string) => ({
  [DEV_USER_HEADER]: userId,
  'x-branch-id': branchId,
});
const check = (userId: string, body: object, branchId = ids.tpe) =>
  request(app.getHttpServer()).post('/scheduling/check').set(as(userId, branchId)).send(body);
const candidate = (over: Record<string, unknown> = {}) => ({
  classId: ids.tpeClass,
  teacherId: ids.wang,
  classroomId: ids.roomA,
  startsAt: iso('19:30'),
  endsAt: iso('21:30'),
  ...over,
});

describe('POST /scheduling/check', () => {
  it('老師角色不能使用', async () => {
    await check(ids.teacherUser, { candidates: [candidate()] }).expect(403);
  });

  it('沒有衝突 → ok', async () => {
    const res = await check(ids.staff, { candidates: [candidate()] }).expect(200);
    expect(res.body).toEqual({ ok: true, conflicts: [] });
  });

  it('一次回報所有衝突；其他分校的課堂只顯示為忙碌', async () => {
    const res = await check(ids.staff, {
      candidates: [
        // 板橋 18:40 下課，台北 19:00 開始 → 交通緩衝不足
        candidate({ startsAt: iso('19:00'), endsAt: iso('21:00') }),
        // 與台北 B 班同時段、同教室；而且超出可授課時段（22:00 後）
        candidate({ startsAt: iso('14:00'), endsAt: iso('15:00') }),
        candidate({ startsAt: iso('21:30'), endsAt: iso('22:30'), classroomId: null }),
      ],
    }).expect(200);
    expect(res.body.ok).toBe(false);
    expect(
      res.body.conflicts.map((c: { type: string; candidateIndex: number }) => [
        c.candidateIndex,
        c.type,
      ]),
    ).toEqual([
      [0, 'TRAVEL_BUFFER'],
      [1, 'TEACHER_OVERLAP'],
      [1, 'CLASSROOM_OVERLAP'],
      [2, 'OUTSIDE_AVAILABILITY'],
    ]);

    const buffer = res.body.conflicts[0];
    expect(buffer).toMatchObject({
      message: '老師同一天在其他分校有課，兩堂之間至少要間隔 30 分鐘',
      bufferMinutes: 30,
      conflictingWith: {
        kind: 'SESSION',
        sessionId: null,
        classId: null,
        branchId: ids.ntp,
        startsAt: iso('16:30'),
        endsAt: iso('18:40'),
      },
    });
    expect(res.body.conflicts[1].conflictingWith).toMatchObject({
      sessionId: ids.tpeSession,
      classId: ids.tpeClass2,
    });
  });

  it('總部可以看到其他分校課堂的細節', async () => {
    const res = await check(ids.hq, {
      candidates: [candidate({ startsAt: iso('17:00'), endsAt: iso('18:00') })],
    }).expect(200);
    expect(res.body.conflicts[0]).toMatchObject({
      type: 'TEACHER_OVERLAP',
      conflictingWith: { sessionId: ids.ntpSession, classId: ids.ntpClass },
    });
  });

  it('excludeSessionIds：改期時不和原課堂比對', async () => {
    const res = await check(ids.staff, {
      candidates: [
        candidate({ classId: ids.tpeClass2, startsAt: iso('13:30'), endsAt: iso('15:30') }),
      ],
      excludeSessionIds: [ids.tpeSession],
    }).expect(200);
    expect(res.body).toEqual({ ok: true, conflicts: [] });
  });

  it('已取消的課堂不算衝突', async () => {
    await prisma.session.update({ where: { id: ids.tpeSession }, data: { status: 'CANCELLED' } });
    try {
      const res = await check(ids.staff, {
        candidates: [candidate({ startsAt: iso('13:00'), endsAt: iso('15:00') })],
      }).expect(200);
      expect(res.body.ok).toBe(true);
    } finally {
      await prisma.session.update({ where: { id: ids.tpeSession }, data: { status: 'SCHEDULED' } });
    }
  });

  it('班級必須屬於目前分校', async () => {
    const res = await check(ids.staff, { candidates: [candidate({ classId: ids.ntpClass })] });
    expect(res.status).toBe(404);
  });

  it('停用的老師不能排課', async () => {
    const res = await check(ids.staff, {
      candidates: [candidate({ teacherId: ids.retired })],
    }).expect(422);
    expect(res.body.message).toBe('老師已停用，不能排課');
  });

  it('開始時間不早於結束時間 → 400', async () => {
    const res = await check(ids.staff, {
      candidates: [candidate(), candidate({ endsAt: iso('19:30') })],
    }).expect(400);
    expect(res.body.message).toBe('第 2 堂的開始時間必須早於結束時間');
  });

  it('候選課堂不可為空', async () => {
    await check(ids.staff, { candidates: [] }).expect(400);
  });
});

describe('分校設定、教室與學生衝堂', () => {
  it('交通緩衝用分校設定（取兩個分校中較長的）', async () => {
    await prisma.branchSetting.create({ data: { branchId: ids.ntp, travelBufferMinutes: 60 } });
    try {
      // 板橋 18:40 下課，台北 19:30 開始：間隔 50 分鐘，板橋要求 60 分鐘
      const res = await check(ids.staff, { candidates: [candidate()] }).expect(200);
      expect(res.body.conflicts).toEqual([
        expect.objectContaining({
          type: 'TRAVEL_BUFFER',
          bufferMinutes: 60,
          message: '老師同一天在其他分校有課，兩堂之間至少要間隔 60 分鐘',
        }),
      ]);
    } finally {
      await prisma.branchSetting.deleteMany({ where: { branchId: ids.ntp } });
    }
  });

  it('教室必須屬於目前分校且在使用中', async () => {
    const other = await check(ids.staff, { candidates: [candidate({ classroomId: ids.roomNtp })] });
    expect(other.status).toBe(404);
    const closed = await prisma.classroom.create({
      data: { branchId: ids.tpe, name: `停用-${tag}`, capacity: 10, active: false },
    });
    const res = await check(ids.staff, {
      candidates: [candidate({ classroomId: closed.id })],
    }).expect(422);
    expect(res.body.message).toBe(`教室「停用-${tag}」已停用，不能排課`);
  });

  it('學生同時段在其他分校有課 → STUDENT_OVERLAP；插班生還沒開始上的堂次不算', async () => {
    const student = await prisma.student.create({ data: { code: `${tag}-S1`, name: '小明' } });
    await prisma.enrollment.create({
      data: { studentId: student.id, classId: ids.tpeClass, branchId: ids.tpe },
    });
    const ntpEnrollment = await prisma.enrollment.create({
      data: { studentId: student.id, classId: ids.ntpClass, branchId: ids.ntp },
    });
    // 板橋 C 班第 1 堂 16:30–18:40；候選課堂 17:00–18:00
    const body = { candidates: [candidate({ startsAt: iso('17:00'), endsAt: iso('18:00') })] };
    const res = await check(ids.staff, body).expect(200);
    const studentConflict = res.body.conflicts.find(
      (c: { type: string }) => c.type === 'STUDENT_OVERLAP',
    );
    expect(studentConflict).toMatchObject({
      candidateIndex: 0,
      message: '有 1 位學生在這個時段已有其他課程',
      studentIds: [student.id],
      conflictingWith: { kind: 'SESSION', sessionId: null, classId: null, branchId: ids.ntp },
    });

    // 從第 2 堂才開始上板橋的課：第 1 堂不算衝堂
    await prisma.enrollment.update({
      where: { id: ntpEnrollment.id },
      data: { startSessionSeq: 2 },
    });
    const later = await check(ids.staff, body).expect(200);
    expect(later.body.conflicts.map((c: { type: string }) => c.type)).not.toContain(
      'STUDENT_OVERLAP',
    );
  });
});
