import { describe, expect, it } from 'vitest';
import { type ScheduleRule, expandSchedules } from './expand-schedules';

const rule = (over: Partial<ScheduleRule> = {}): ScheduleRule => ({
  id: 'r-tue',
  weekday: 2,
  startMinute: 19 * 60,
  endMinute: 21 * 60,
  teacherId: 'wang',
  classroomId: 'A101',
  effectiveFrom: '2027-01-01',
  effectiveTo: null,
  ...over,
});

const dates = (list: ReturnType<typeof expandSchedules>) => list.map((s) => s.date);

describe('expandSchedules', () => {
  it('從開班日起依星期展開，堂次連續，時間為台北時間', () => {
    const out = expandSchedules({
      from: '2027-03-01',
      firstSeq: 1,
      count: 3,
      schedules: [rule()],
      holidays: new Set(),
    });
    expect(dates(out)).toEqual(['2027-03-02', '2027-03-09', '2027-03-16']);
    expect(out.map((s) => s.seq)).toEqual([1, 2, 3]);
    expect(out[0]).toMatchObject({
      startsAt: new Date('2027-03-02T11:00:00.000Z'),
      endsAt: new Date('2027-03-02T13:00:00.000Z'),
      teacherId: 'wang',
      classroomId: 'A101',
    });
  });

  it('每週兩堂：同一週依日期與時刻排序', () => {
    const out = expandSchedules({
      from: '2027-03-01',
      firstSeq: 1,
      count: 4,
      schedules: [rule({ id: 'r-thu', weekday: 4 }), rule()],
      holidays: new Set(),
    });
    expect(dates(out)).toEqual(['2027-03-02', '2027-03-04', '2027-03-09', '2027-03-11']);
  });

  it('國定假日停課：跳過並順延，總堂數不變', () => {
    const out = expandSchedules({
      from: '2027-03-01',
      firstSeq: 1,
      count: 3,
      schedules: [rule()],
      holidays: new Set(['2027-03-09']),
    });
    expect(dates(out)).toEqual(['2027-03-02', '2027-03-16', '2027-03-23']);
    expect(out.map((s) => s.seq)).toEqual([1, 2, 3]);
  });

  it('規則有生效期間：換老師的新規則接手', () => {
    const out = expandSchedules({
      from: '2027-03-01',
      firstSeq: 1,
      count: 4,
      schedules: [
        rule({ id: 'old', effectiveTo: '2027-03-10' }),
        rule({ id: 'new', teacherId: 'lee', effectiveFrom: '2027-03-11' }),
      ],
      holidays: new Set(),
    });
    expect(out.map((s) => [s.date, s.teacherId])).toEqual([
      ['2027-03-02', 'wang'],
      ['2027-03-09', 'wang'],
      ['2027-03-16', 'lee'],
      ['2027-03-23', 'lee'],
    ]);
  });

  it('同一天兩條規則：依開始時刻排序，達到堂數就停', () => {
    const out = expandSchedules({
      from: '2027-03-02',
      firstSeq: 5,
      count: 3,
      schedules: [rule({ id: 'b', startMinute: 1260, endMinute: 1320 }), rule({ id: 'a' })],
      holidays: new Set(),
    });
    expect(out.map((s) => [s.seq, s.date, s.scheduleId])).toEqual([
      [5, '2027-03-02', 'a'],
      [6, '2027-03-02', 'b'],
      [7, '2027-03-09', 'a'],
    ]);
  });

  it('規則排不滿時回傳已排出的部分', () => {
    const out = expandSchedules({
      from: '2027-03-01',
      firstSeq: 1,
      count: 10,
      schedules: [rule({ effectiveTo: '2027-03-20' })],
      holidays: new Set(),
    });
    expect(out).toHaveLength(3);
  });

  it('沒有規則或堂數為 0 時回傳空陣列', () => {
    const base = { from: '2027-03-01', firstSeq: 1, holidays: new Set<string>() };
    expect(expandSchedules({ ...base, count: 3, schedules: [] })).toEqual([]);
    expect(expandSchedules({ ...base, count: 0, schedules: [rule()] })).toEqual([]);
  });
});
