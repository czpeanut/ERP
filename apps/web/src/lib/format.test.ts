import { describe, expect, it } from 'vitest';
import {
  formatDate,
  formatDateTime,
  formatMinuteOfDay,
  formatMoney,
  formatWeekday,
} from './format';

describe('format', () => {
  it('金額加千分位', () => {
    expect(formatMoney(12345)).toBe('NT$12,345');
    expect(formatMoney(0)).toBe('NT$0');
    expect(formatMoney(-800)).toBe('-NT$800');
  });

  it('金額不接受小數', () => {
    expect(() => formatMoney(12.5)).toThrow();
  });

  it('時間點以台北時間顯示', () => {
    expect(formatDateTime('2027-03-02T11:00:00.000Z')).toBe('2027/03/02 19:00');
    // UTC 前一天 16:30 = 台北隔天 00:30
    expect(formatDateTime('2027-03-01T16:30:00.000Z')).toBe('2027/03/02 00:30');
  });

  it('台北日期不做時區換算', () => {
    expect(formatDate('2027-03-02')).toBe('2027/03/02');
    expect(formatDate(null)).toBe('—');
  });

  it('每天的時刻與星期', () => {
    expect(formatMinuteOfDay(1140)).toBe('19:00');
    expect(formatMinuteOfDay(0)).toBe('00:00');
    expect(formatMinuteOfDay(1440)).toBe('24:00');
    expect(formatWeekday(0)).toBe('星期日');
    expect(formatWeekday(6)).toBe('星期六');
  });
});
