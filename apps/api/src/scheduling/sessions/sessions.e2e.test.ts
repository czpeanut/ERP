/**
 * 停課日、班級排課規則、課堂展開與單堂異動的端對端測試（連線到 DATABASE_URL 的資料庫）。
 * 測試資料以隨機代碼建立，afterAll 刪除。
 */
import 'reflect-metadata';
import { type INestApplication, Injectable } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPrismaClient } from '@erp/db';
import { AppModule } from '../../app.module';
import { DEV_USER_HEADER } from '../../common/auth/authentication.service';
import { type DomainEvent, OnDomainEvent } from '../../common/events/domain-event-bus';

process.env.DEV_AUTH = 'true';

const prisma = createPrismaClient();
const tag = `a2s${Date.now()}`;
let app: INestApplication;
const ids = {} as Record<
  | 'tpe'
  | 'ntp'
  | 'hq'
  | 'staff'
  | 'ntpStaff'
  | 'teacherUser'
  | 'course'
  | 'klass'
  | 'other'
  | 'roomA'
  | 'roomB'
  | 'wang'
  | 'lee',
  string
>;

const received: DomainEvent<'session.cancelled' | 'session.rescheduled'>[] = [];

@Injectable()
class EventRecorder {
  @OnDomainEvent('session.cancelled')
  cancelled(e: DomainEvent<'session.cancelled'>) {
    received.push(e);
  }
  @OnDomainEvent('session.rescheduled')
  rescheduled(e: DomainEvent<'session.rescheduled'>) {
    received.push(e);
  }
}

const d = (s: string) => new Date(`${s}T00:00:00Z`);

beforeAll(async () => {
  const branch = (code: string) =>
    prisma.branch.create({ data: { code: `${tag}-${code}`, name: code, county: '臺北市' } });
  const user = (name: string) =>
    prisma.user.create({ data: { email: `${tag}-${name}@example.com`, name } });

  ids.tpe = (await branch('TPE')).id;
  ids.ntp = (await branch('NTP')).id;
  ids.hq = (await user('hq')).id;
  ids.staff = (await user('staff')).id;
  ids.ntpStaff = (await user('ntpstaff')).id;
  ids.teacherUser = (await user('teacher')).id;
  await prisma.userBranchRole.createMany({
    data: [
      { userId: ids.hq, branchId: null, role: 'HQ_ADMIN' },
      { userId: ids.staff, branchId: ids.tpe, role: 'STAFF' },
      { userId: ids.ntpStaff, branchId: ids.ntp, role: 'STAFF' },
      { userId: ids.teacherUser, branchId: ids.tpe, role: 'TEACHER' },
    ],
  });
  ids.course = (
    await prisma.course.create({ data: { code: `${tag}-MATH`, name: '數學', subject: '數學' } })
  ).id;
  const klass = (code: string, totalSessions: number) =>
    prisma.class.create({
      data: {
        branchId: ids.tpe,
        courseId: ids.course,
        code,
        name: code,
        termStart: d('2031-03-01'),
        termEnd: d('2031-06-30'),
        totalSessions,
        capacity: 20,
        status: 'OPEN',
      },
    });
  ids.klass = (await klass('A', 4)).id;
  ids.other = (await klass('B', 2)).id;
  ids.roomA = (
    await prisma.classroom.create({ data: { branchId: ids.tpe, name: 'A101', capacity: 20 } })
  ).id;
  ids.roomB = (
    await prisma.classroom.create({ data: { branchId: ids.tpe, name: 'B202', capacity: 20 } })
  ).id;
  const teacher = (name: string) =>
    prisma.teacher.create({
      data: {
        name: `${tag} ${name}`,
        availabilities: {
          create: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
            weekday,
            startMinute: 8 * 60,
            endMinute: 22 * 60,
            effectiveFrom: d('2031-01-01'),
          })),
        },
      },
    });
  ids.wang = (await teacher('王老師')).id;
  ids.lee = (await teacher('李老師')).id;

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
    providers: [EventRecorder],
  }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app?.close();
  const teacherIds = [ids.wang, ids.lee];
  await prisma.session.deleteMany({ where: { classId: { in: [ids.klass, ids.other] } } });
  await prisma.classSchedule.deleteMany({ where: { classId: { in: [ids.klass, ids.other] } } });
  await prisma.holiday.deleteMany({ where: { name: { startsWith: tag } } });
  await prisma.teacherAvailability.deleteMany({ where: { teacherId: { in: teacherIds } } });
  await prisma.teacher.deleteMany({ where: { id: { in: teacherIds } } });
  await prisma.class.deleteMany({ where: { courseId: ids.course } });
  await prisma.classroom.deleteMany({ where: { branchId: ids.tpe } });
  await prisma.course.deleteMany({ where: { id: ids.course } });
  const userIds = [ids.hq, ids.staff, ids.ntpStaff, ids.teacherUser];
  await prisma.userBranchRole.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.branch.deleteMany({ where: { code: { startsWith: tag } } });
  await prisma.$disconnect();
});

beforeEach(() => {
  received.length = 0;
});

const as = (userId: string, branchId = ids.tpe) => ({
  [DEV_USER_HEADER]: userId,
  'x-branch-id': branchId,
});
const http = () => request(app.getHttpServer());
const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+08:00`).toISOString();

describe('停課日', () => {
  it('分校設定自己的停課日；全分校停課日只有總部可以設定', async () => {
    await http()
      .post('/holidays')
      .set(as(ids.staff))
      .send({ date: '2031-03-11', name: `${tag} 分校停課` })
      .expect(201);
    const forbidden = await http()
      .post('/holidays')
      .set(as(ids.staff))
      .send({ date: '2031-03-12', name: `${tag} x`, allBranches: true })
      .expect(403);
    expect(forbidden.body.message).toBe('全分校的停課日只有總部可以設定');
    const national = await http()
      .post('/holidays')
      .set(as(ids.hq))
      .send({ date: '2031-04-04', name: `${tag} 兒童節`, allBranches: true })
      .expect(201);
    expect(national.body.branchId).toBeNull();

    const dup = await http()
      .post('/holidays')
      .set(as(ids.staff))
      .send({ date: '2031-03-11', name: `${tag} 重複` })
      .expect(409);
    expect(dup.body.code).toBe('DUPLICATE');

    // 台北看得到兩筆；板橋只看得到全分校的
    const tpe = await http()
      .get('/holidays')
      .query({ from: '2031-03-01', to: '2031-04-30' })
      .set(as(ids.staff))
      .expect(200);
    expect(tpe.body.map((h: { date: string }) => h.date)).toEqual(['2031-03-11', '2031-04-04']);
    const ntp = await http()
      .get('/holidays')
      .query({ from: '2031-03-01', to: '2031-04-30' })
      .set(as(ids.ntpStaff, ids.ntp))
      .expect(200);
    expect(ntp.body.map((h: { date: string }) => h.date)).toEqual(['2031-04-04']);

    // 分校不能刪全分校的停課日
    await http().delete(`/holidays/${national.body.id}`).set(as(ids.staff)).expect(403);
  });
});

describe('班級排課規則', () => {
  it('新增、修改、刪除；老師角色不能修改', async () => {
    const body = {
      weekday: 2,
      startMinute: 19 * 60,
      endMinute: 21 * 60,
      teacherId: ids.wang,
      classroomId: ids.roomA,
      effectiveFrom: '2031-03-01',
    };
    await http()
      .post(`/classes/${ids.klass}/schedules`)
      .set(as(ids.teacherUser))
      .send(body)
      .expect(403);
    const tue = await http()
      .post(`/classes/${ids.klass}/schedules`)
      .set(as(ids.staff))
      .send(body)
      .expect(201);
    expect(tue.body).toMatchObject({ classId: ids.klass, weekday: 2, effectiveTo: null });

    const tmp = await http()
      .post(`/classes/${ids.klass}/schedules`)
      .set(as(ids.staff))
      .send({ ...body, weekday: 5 })
      .expect(201);
    const patched = await http()
      .patch(`/classes/${ids.klass}/schedules/${tmp.body.id}`)
      .set(as(ids.staff))
      .send({ weekday: 4 })
      .expect(200);
    expect(patched.body.weekday).toBe(4);

    const bad = await http()
      .patch(`/classes/${ids.klass}/schedules/${tmp.body.id}`)
      .set(as(ids.staff))
      .send({ endMinute: 19 * 60 })
      .expect(400);
    expect(bad.body.message).toBe('開始時刻必須早於結束時刻');

    const list = await http().get(`/classes/${ids.klass}/schedules`).set(as(ids.teacherUser));
    expect(list.status).toBe(200);
    expect(list.body.map((s: { weekday: number }) => s.weekday)).toEqual([2, 4]);
  });

  it('其他分校的班級 → 404', async () => {
    await http().get(`/classes/${ids.klass}/schedules`).set(as(ids.ntpStaff, ids.ntp)).expect(404);
  });
});

describe('課堂展開', () => {
  it('預覽：每週二、四，跳過分校停課日 3/11（四）並順延', async () => {
    const res = await http()
      .post(`/classes/${ids.klass}/sessions/generate`)
      .set(as(ids.staff))
      .send({ dryRun: true })
      .expect(200);
    expect(res.body.created).toBe(false);
    expect(res.body.conflicts).toEqual([]);
    expect(res.body.sessions.map((s: { seq: number; date: string }) => [s.seq, s.date])).toEqual([
      [1, '2031-03-04'],
      [2, '2031-03-06'],
      [3, '2031-03-13'], // 3/11 停課，順延
      [4, '2031-03-18'],
    ]);
    expect(await prisma.session.count({ where: { classId: ids.klass } })).toBe(0);
  });

  it('有衝突時列出全部、不寫入', async () => {
    // 另一個班在 3/4 與 3/13 同時段用了王老師與 A101
    await prisma.session.createMany({
      data: ['2031-03-04', '2031-03-13'].map((date, i) => ({
        classId: ids.other,
        branchId: ids.tpe,
        seq: i + 1,
        teacherId: ids.wang,
        classroomId: ids.roomA,
        startsAt: new Date(at(date, '20:00')),
        endsAt: new Date(at(date, '22:00')),
      })),
    });
    try {
      const res = await http()
        .post(`/classes/${ids.klass}/sessions/generate`)
        .set(as(ids.staff))
        .send({})
        .expect(409);
      expect(res.body.code).toBe('SESSION_CONFLICT');
      expect(
        res.body.details.conflicts.map((c: { candidateIndex: number; type: string }) => [
          c.candidateIndex,
          c.type,
        ]),
      ).toEqual([
        [0, 'TEACHER_OVERLAP'],
        [0, 'CLASSROOM_OVERLAP'],
        [2, 'TEACHER_OVERLAP'],
        [2, 'CLASSROOM_OVERLAP'],
      ]);
      expect(await prisma.session.count({ where: { classId: ids.klass } })).toBe(0);
    } finally {
      await prisma.session.deleteMany({ where: { classId: ids.other } });
    }
  });

  it('沒有衝突就寫入，堂次連續；已有課堂時不能重新展開', async () => {
    const res = await http()
      .post(`/classes/${ids.klass}/sessions/generate`)
      .set(as(ids.staff))
      .send({})
      .expect(200);
    expect(res.body.created).toBe(true);
    expect(res.body.sessions.every((s: { id: string | null }) => s.id)).toBe(true);
    const rows = await prisma.session.findMany({
      where: { classId: ids.klass },
      orderBy: { seq: 'asc' },
    });
    expect(rows.map((r) => r.seq)).toEqual([1, 2, 3, 4]);
    expect(rows.every((r) => r.branchId === ids.tpe && r.status === 'SCHEDULED')).toBe(true);
    expect(rows[0]!.startsAt.toISOString()).toBe(at('2031-03-04', '19:00'));

    const audit = await prisma.auditLog.count({
      where: { entity: 'sessions', entityId: { in: rows.map((r) => r.id) }, action: 'create' },
    });
    expect(audit).toBe(4);

    const again = await http()
      .post(`/classes/${ids.klass}/sessions/generate`)
      .set(as(ids.staff))
      .send({})
      .expect(409);
    expect(again.body.message).toBe('這個班級已經有課堂，不能重新展開');
  });

  it('排課規則不足以排滿總堂數 → 422', async () => {
    await http()
      .post(`/classes/${ids.other}/schedules`)
      .set(as(ids.staff))
      .send({
        weekday: 1,
        startMinute: 600,
        endMinute: 720,
        teacherId: ids.lee,
        effectiveFrom: '2031-03-01',
        effectiveTo: '2031-03-05',
      })
      .expect(201);
    const res = await http()
      .post(`/classes/${ids.other}/sessions/generate`)
      .set(as(ids.staff))
      .send({})
      .expect(422);
    expect(res.body.message).toContain('不足總堂數 2 堂');
  });
});

describe('單堂異動', () => {
  const sessionOf = async (seq: number) =>
    prisma.session.findFirstOrThrow({ where: { classId: ids.klass, seq } });

  it('改期與換老師：衝突檢查排除原課堂，發出 session.rescheduled', async () => {
    const s = await sessionOf(1);
    // 往後挪 30 分鐘：與自己原本的時段重疊，但不算衝突
    const res = await http()
      .patch(`/sessions/${s.id}`)
      .set(as(ids.staff))
      .send({
        startsAt: at('2031-03-04', '19:30'),
        endsAt: at('2031-03-04', '21:30'),
        teacherId: ids.lee,
      })
      .expect(200);
    expect(res.body).toMatchObject({ teacherId: ids.lee, startsAt: at('2031-03-04', '19:30') });
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({
      name: 'session.rescheduled',
      payload: {
        sessionId: s.id,
        classId: ids.klass,
        branchId: ids.tpe,
        previous: { teacherId: ids.wang, startsAt: at('2031-03-04', '19:00') },
        current: { teacherId: ids.lee, startsAt: at('2031-03-04', '19:30') },
        actorUserId: ids.staff,
      },
    });
  });

  it('換到已被占用的教室 → 409，不寫入、不發事件', async () => {
    const s2 = await sessionOf(2);
    const s3 = await sessionOf(3);
    // 把第 3 堂移到第 2 堂的時段（同老師、同教室）
    const res = await http()
      .patch(`/sessions/${s3.id}`)
      .set(as(ids.staff))
      .send({ startsAt: s2.startsAt.toISOString(), endsAt: s2.endsAt.toISOString() })
      .expect(409);
    expect(res.body.code).toBe('SESSION_CONFLICT');
    expect(res.body.details.conflicts.map((c: { type: string }) => c.type)).toEqual([
      'TEACHER_OVERLAP',
      'CLASSROOM_OVERLAP',
    ]);
    expect((await sessionOf(3)).startsAt).toEqual(s3.startsAt);
    expect(received).toHaveLength(0);
  });

  it('取消課堂發出 session.cancelled；已取消的不能再改', async () => {
    const s = await sessionOf(4);
    const res = await http()
      .post(`/sessions/${s.id}/cancel`)
      .set(as(ids.staff))
      .send({ reason: '颱風停課' })
      .expect(200);
    expect(res.body).toMatchObject({ status: 'CANCELLED', cancelReason: '颱風停課' });
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({
      name: 'session.cancelled',
      payload: { sessionId: s.id, seq: 4, reason: '颱風停課', branchId: ids.tpe },
    });

    const again = await http()
      .post(`/sessions/${s.id}/cancel`)
      .set(as(ids.staff))
      .send({ reason: 'x' })
      .expect(409);
    expect(again.body.message).toBe('這堂課已經取消');
  });

  it('其他分校看不到這堂課 → 404', async () => {
    const s = await sessionOf(2);
    await http()
      .patch(`/sessions/${s.id}`)
      .set(as(ids.ntpStaff, ids.ntp))
      .send({ classroomId: null })
      .expect(404);
  });

  it('換教室', async () => {
    const s = await sessionOf(2);
    const res = await http()
      .patch(`/sessions/${s.id}`)
      .set(as(ids.staff))
      .send({ classroomId: ids.roomB })
      .expect(200);
    expect(res.body.classroomId).toBe(ids.roomB);
    expect(received[0]?.payload).toMatchObject({
      previous: { classroomId: ids.roomA },
      current: { classroomId: ids.roomB },
    });
  });
});
