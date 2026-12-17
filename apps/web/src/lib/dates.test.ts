import { describe, expect, it } from 'vitest';
import { addDays, minDate, todayTaipei } from './dates';

describe('dates', () => {
  it('今天以台北時間判斷', () => {
    // UTC 16:30 = 台北隔天 00:30
    expect(todayTaipei(new Date('2027-03-01T16:30:00Z'))).toBe('2027-03-02');
    expect(todayTaipei(new Date('2027-03-01T15:59:00Z'))).toBe('2027-03-01');
  });

  it('日期加減天數，跨月與閏年', () => {
    expect(addDays('2027-02-27', 2)).toBe('2027-03-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDays('2027-02-16', 92)).toBe('2027-05-19');
  });

  it('較早的日期', () => {
    expect(minDate('2027-05-11', '2027-05-19')).toBe('2027-05-11');
  });
});
