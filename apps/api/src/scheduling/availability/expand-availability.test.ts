import { describe, expect, it } from 'vitest';
import { addDays, taipeiMinuteToUtc, utcToTaipeiMinute, weekdayOf } from '../shared/dates';
import { mergeRanges, subtractRanges } from '../shared/intervals';
import {
  type AvailabilitySlot,
  type WeeklyRule,
  expandAvailability,
  isWithinAvailability,
} from './expand-availability';

const t = (iso: string) => new Date(iso);
const r = (a: string, b: string) => ({ start: t(a), end: t(b) });
const fmt = (slots: AvailabilitySlot[]) =>
  slots.map((s) => [s.startsAt.toISOString(), s.endsAt.toISOString(), s.branchId]);

const rule = (over: Partial<WeeklyRule> = {}): WeeklyRule => ({
  weekday: 2,
  startMinute: 18 * 60,
  endMinute: 22 * 60,
  branchId: null,
  effectiveFrom: '2027-01-01',
  effectiveTo: null,
  ...over,
});

describe('dates', () => {
  it('台北日期與時刻換算成 UTC', () => {
    expect(taipeiMinuteToUtc('2027-03-02', 19 * 60).toISOString()).toBe('2027-03-02T11:00:00.000Z');
    expect(taipeiMinuteToUtc('2027-03-02', 0).toISOString()).toBe('2027-03-01T16:00:00.000Z');
    expect(taipeiMinuteToUtc('2027-03-02', 1440).toISOString()).toBe('2027-03-02T16:00:00.000Z');
    expect(utcToTaipeiMinute(t('2027-03-01T16:30:00Z'))).toEqual({
      date: '2027-03-02',
      minute: 30,
    });
  });

  it('星期幾與日期加減', () => {
    expect(weekdayOf('2027-03-02')).toBe(2);
    expect(weekdayOf('2027-03-07')).toBe(0);
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
  });
});

describe('intervals', () => {
  it('合併重疊與接續的區間', () => {
    const merged = mergeRanges([
      r('2027-01-01T03:00Z', '2027-01-01T04:00Z'),
      r('2027-01-01T01:00Z', '2027-01-01T02:00Z'),
      r('2027-01-01T02:00Z', '2027-01-01T03:30Z'),
    ]);
    expect(merged).toEqual([r('2027-01-01T01:00Z', '2027-01-01T04:00Z')]);
  });

  it('扣除區間會切開中間', () => {
    const out = subtractRanges(
      [r('2027-01-01T01:00Z', '2027-01-01T05:00Z')],
      [r('2027-01-01T02:00Z', '2027-01-01T03:00Z')],
    );
    expect(out).toEqual([
      r('2027-01-01T01:00Z', '2027-01-01T02:00Z'),
      r('2027-01-01T03:00Z', '2027-01-01T05:00Z'),
    ]);
  });
});

describe('expandAvailability', () => {
  it('依星期展開每週時段（台北時間）', () => {
    // 2027-03-01（一）～ 2027-03-14（日），每週二 18:00–22:00
    const slots = expandAvailability([rule()], [], '2027-03-01', '2027-03-14');
    expect(fmt(slots)).toEqual([
      ['2027-03-02T10:00:00.000Z', '2027-03-02T14:00:00.000Z', null],
      ['2027-03-09T10:00:00.000Z', '2027-03-09T14:00:00.000Z', null],
    ]);
  });

  it('只在生效期間內展開', () => {
    const slots = expandAvailability(
      [rule({ effectiveFrom: '2027-03-05', effectiveTo: '2027-03-12' })],
      [],
      '2027-03-01',
      '2027-03-31',
    );
    expect(slots.map((s) => s.startsAt.toISOString())).toEqual(['2027-03-09T10:00:00.000Z']);
  });

  it('不同分校的時段分開回傳，同分校的時段合併', () => {
    const slots = expandAvailability(
      [
        rule({ startMinute: 9 * 60, endMinute: 12 * 60, branchId: 'A' }),
        rule({ startMinute: 12 * 60, endMinute: 13 * 60, branchId: 'A' }),
        rule({ startMinute: 9 * 60, endMinute: 10 * 60, branchId: 'B' }),
      ],
      [],
      '2027-03-02',
      '2027-03-02',
    );
    expect(fmt(slots)).toEqual([
      ['2027-03-02T01:00:00.000Z', '2027-03-02T05:00:00.000Z', 'A'],
      ['2027-03-02T01:00:00.000Z', '2027-03-02T02:00:00.000Z', 'B'],
    ]);
  });

  it('UNAVAILABLE 例外從所有分校的時段扣除；EXTRA 加開任何分校的時段', () => {
    const slots = expandAvailability(
      [rule(), rule({ branchId: 'A' })],
      [
        { kind: 'UNAVAILABLE', startsAt: t('2027-03-02T11:00Z'), endsAt: t('2027-03-02T12:00Z') },
        { kind: 'EXTRA', startsAt: t('2027-03-03T01:00Z'), endsAt: t('2027-03-03T03:00Z') },
      ],
      '2027-03-01',
      '2027-03-07',
    );
    expect(fmt(slots)).toEqual([
      ['2027-03-02T10:00:00.000Z', '2027-03-02T11:00:00.000Z', null],
      ['2027-03-02T10:00:00.000Z', '2027-03-02T11:00:00.000Z', 'A'],
      ['2027-03-02T12:00:00.000Z', '2027-03-02T14:00:00.000Z', null],
      ['2027-03-02T12:00:00.000Z', '2027-03-02T14:00:00.000Z', 'A'],
      ['2027-03-03T01:00:00.000Z', '2027-03-03T03:00:00.000Z', null],
    ]);
  });

  it('例外裁切到查詢期間內', () => {
    const slots = expandAvailability(
      [],
      [{ kind: 'EXTRA', startsAt: t('2027-02-28T10:00Z'), endsAt: t('2027-03-01T20:00Z') }],
      '2027-03-01',
      '2027-03-01',
    );
    // 2027-03-01 台北 = [2027-02-28T16:00Z, 2027-03-01T16:00Z)
    expect(fmt(slots)).toEqual([['2027-02-28T16:00:00.000Z', '2027-03-01T16:00:00.000Z', null]]);
  });
});

describe('isWithinAvailability', () => {
  const slots = expandAvailability(
    [
      rule({ startMinute: 18 * 60, endMinute: 20 * 60, branchId: 'A' }),
      rule({ startMinute: 20 * 60, endMinute: 22 * 60 }),
    ],
    [],
    '2027-03-02',
    '2027-03-02',
  );

  it('跨越「本分校」與「任何分校」相接的時段仍算在可授課時段內', () => {
    expect(isWithinAvailability(slots, r('2027-03-02T11:00Z', '2027-03-02T13:00Z'), 'A')).toBe(
      true,
    );
  });

  it('其他分校只能用「任何分校」的時段', () => {
    expect(isWithinAvailability(slots, r('2027-03-02T11:00Z', '2027-03-02T13:00Z'), 'B')).toBe(
      false,
    );
    expect(isWithinAvailability(slots, r('2027-03-02T12:00Z', '2027-03-02T14:00Z'), 'B')).toBe(
      true,
    );
  });

  it('超出可授課時段邊界', () => {
    expect(isWithinAvailability(slots, r('2027-03-02T13:00Z', '2027-03-02T14:30Z'), 'A')).toBe(
      false,
    );
  });
});
