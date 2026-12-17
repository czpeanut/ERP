/**
 * nextUnheldSessionSeq 的測試（連線到 DATABASE_URL 的資料庫）。
 * 測試資料以隨機代碼建立，afterAll 刪除。
 */
import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '@erp/db';
import { PrismaModule } from '../../prisma/prisma.module';
import { SessionQueriesModule, SessionQueriesService } from '../session-query.service';

const prisma = createPrismaClient();
const tag = `a2q${Date.now()}`;
const ids = {} as Record<'tpe' | 'ntp' | 'course' | 'klass' | 'empty' | 'teacher', string>;
let service: SessionQueriesService;

const at = (date: string, hhmm = '19:00') => new Date(`${date}T${hhmm}:00+08:00`);

beforeAll(async () => {
  ids.tpe = (
    await prisma.branch.create({ data: { code: `${tag}-TPE`, name: 'TPE', county: '臺北市' } })
  ).id;
  ids.ntp = (
    await prisma.branch.create({ data: { code: `${tag}-NTP`, name: 'NTP', county: '新北市' } })
  ).id;
  ids.course = (
    await prisma.course.create({ data: { code: `${tag}-C`, name: '數學', subject: '數學' } })
  ).id;
  const klass = (code: string) =>
    prisma.class.create({
      data: {
        branchId: ids.tpe,
        courseId: ids.course,
        code,
        name: code,
        termStart: new Date('2031-03-01T00:00:00Z'),
        termEnd: new Date('2031-06-30T00:00:00Z'),
        totalSessions: 4,
        capacity: 20,
      },
    });
  ids.klass = (await klass('A')).id;
  ids.empty = (await klass('B')).id;
  ids.teacher = (await prisma.teacher.create({ data: { name: `${tag} 老師` } })).id;

  // 第 1 堂 3/4、第 2 堂 3/11（取消）、第 2 堂補課 3/12、第 3 堂 3/18、第 4 堂 3/25
  const base = { classId: ids.klass, branchId: ids.tpe, teacherId: ids.teacher };
  const s = (seq: number, date: string, extra: Record<string, unknown> = {}) =>
    prisma.session.create({
      data: { ...base, seq, startsAt: at(date), endsAt: at(date, '21:00'), ...extra },
    });
  await s(1, '2031-03-04');
  const cancelled = await s(2, '2031-03-11', { status: 'CANCELLED', cancelReason: '颱風' });
  await s(2, '2031-03-12', { isMakeup: true, makeupForId: cancelled.id });
  await s(3, '2031-03-18');
  await s(4, '2031-03-25');

  const moduleRef = await Test.createTestingModule({
    imports: [PrismaModule, SessionQueriesModule],
  }).compile();
  service = moduleRef.get(SessionQueriesService);
});

afterAll(async () => {
  await prisma.session.updateMany({ where: { classId: ids.klass }, data: { makeupForId: null } });
  await prisma.session.deleteMany({ where: { classId: ids.klass } });
  await prisma.teacher.deleteMany({ where: { id: ids.teacher } });
  await prisma.class.deleteMany({ where: { courseId: ids.course } });
  await prisma.course.deleteMany({ where: { id: ids.course } });
  await prisma.branch.deleteMany({ where: { code: { startsWith: tag } } });
  await prisma.$disconnect();
});

describe('nextUnheldSessionSeq', () => {
  const next = (date: Date, branchId = ids.tpe, classId = ids.klass) =>
    service.nextUnheldSessionSeq(branchId, classId, date);

  it('開課前報名 → 第 1 堂', async () => {
    expect(await next(at('2031-03-01', '00:00'))).toBe(1);
  });

  it('第 1 堂開始時間（含）→ 第 1 堂；開始後 → 下一堂', async () => {
    expect(await next(at('2031-03-04', '19:00'))).toBe(1);
    expect(await next(at('2031-03-04', '19:01'))).toBe(2);
  });

  it('原定時間還沒到的取消課堂算尚未上（之後會補課）；已過的取消課堂與補課堂不列入', async () => {
    // 3/5：第 2 堂原定 3/11，已取消、3/12 補課 → 插班生從第 2 堂開始上
    expect(await next(at('2031-03-05'))).toBe(2);
    // 3/11 20:00：第 2 堂原定時間已過（補課 3/12 是補課堂，不列入）→ 第 3 堂
    expect(await next(at('2031-03-11', '20:00'))).toBe(3);
  });

  it('全部上完、沒有課堂、或其他分校 → null', async () => {
    expect(await next(at('2031-03-26'))).toBeNull();
    expect(await next(at('2031-03-01'), ids.tpe, ids.empty)).toBeNull();
    expect(await next(at('2031-03-01'), ids.ntp)).toBeNull();
  });

  it('可在交易內使用', async () => {
    const seq = await prisma.$transaction((tx) =>
      service.nextUnheldSessionSeq(ids.tpe, ids.klass, at('2031-03-10'), tx),
    );
    expect(seq).toBe(2);
  });
});
