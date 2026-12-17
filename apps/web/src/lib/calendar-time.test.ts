import { describe, expect, it } from 'vitest';
import {
  calendarToIso,
  calendarToWeeklySlot,
  isoToCalendar,
  isoToTaipei,
  taipeiToIso,
  timeInputToMinute,
  weeklySlotToCalendar,
} from './calendar-time';

describe('calendar-time', () => {
  it('ISO ↔ 日曆（UTC 時刻 = 台北牆上時間）', () => {
    const d = isoToCalendar('2027-03-02T11:00:00.000Z');
    expect(d.toISOString()).toBe('2027-03-02T19:00:00.000Z');
    expect(calendarToIso(d)).toBe('2027-03-02T11:00:00.000Z');
  });

  it('台北日期＋分鐘數 ↔ ISO，跨日', () => {
    expect(taipeiToIso('2027-03-02', 1140)).toBe('2027-03-02T11:00:00.000Z');
    expect(taipeiToIso('2027-03-02', 30)).toBe('2027-03-01T16:30:00.000Z');
    expect(isoToTaipei('2027-03-01T16:30:00.000Z')).toEqual({ date: '2027-03-02', minute: 30 });
  });

  it('每週時段畫在參考週，拖拉後換回星期幾', () => {
    const { start, end } = weeklySlotToCalendar(2, 1140, 1260);
    expect(start.toISOString()).toBe('2023-01-03T19:00:00.000Z');
    expect(calendarToWeeklySlot(start, end)).toEqual({
      weekday: 2,
      startMinute: 1140,
      endMinute: 1260,
    });
    // 星期日畫在參考週的最後一天（日曆從星期一開始）
    const sunday = weeklySlotToCalendar(0, 600, 720);
    expect(sunday.start.toISOString()).toBe('2023-01-08T10:00:00.000Z');
    expect(calendarToWeeklySlot(sunday.start, sunday.end)).toEqual({
      weekday: 0,
      startMinute: 600,
      endMinute: 720,
    });
  });

  it('結束在午夜視為 1440，跨日不接受', () => {
    const { start, end } = weeklySlotToCalendar(6, 1320, 1440);
    expect(calendarToWeeklySlot(start, end)).toEqual({
      weekday: 6,
      startMinute: 1320,
      endMinute: 1440,
    });
    expect(
      calendarToWeeklySlot(new Date('2023-01-02T22:00:00Z'), new Date('2023-01-03T02:00:00Z')),
    ).toBeNull();
  });

  it('時刻輸入', () => {
    expect(timeInputToMinute('19:30')).toBe(1170);
    expect(timeInputToMinute('24:00')).toBe(1440);
    expect(timeInputToMinute('25:00')).toBeNull();
    expect(timeInputToMinute('7:00')).toBeNull();
  });
});
