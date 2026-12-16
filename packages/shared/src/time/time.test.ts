import { describe, expect, it } from 'vitest';
import {
  fromTaipeiLocal,
  rangesOverlap,
  taipeiWeekday,
  toTaipeiDateString,
  violatesBuffer,
} from './index';

const r = (s: string, e: string) => ({
  start: fromTaipeiLocal('2027-03-02', s),
  end: fromTaipeiLocal('2027-03-02', e),
});

describe('rangesOverlap', () => {
  it('重疊與接續', () => {
    expect(rangesOverlap(r('19:00', '21:00'), r('20:00', '22:00'))).toBe(true);
    expect(rangesOverlap(r('19:00', '21:00'), r('21:00', '22:00'))).toBe(false);
  });
});

describe('violatesBuffer', () => {
  it('跨分校交通緩衝 30 分鐘', () => {
    expect(violatesBuffer(r('17:00', '18:30'), r('18:45', '20:00'), 30)).toBe(true);
    expect(violatesBuffer(r('17:00', '18:30'), r('19:00', '20:00'), 30)).toBe(false);
    expect(violatesBuffer(r('19:00', '20:00'), r('17:00', '18:30'), 30)).toBe(false);
  });
});

describe('台北時間轉換', () => {
  it('UTC 與台北日期', () => {
    const d = fromTaipeiLocal('2027-03-02', '07:00');
    expect(d.toISOString()).toBe('2027-03-01T23:00:00.000Z');
    expect(toTaipeiDateString(d)).toBe('2027-03-02');
    expect(taipeiWeekday(d)).toBe(2); // 2027-03-02 是星期二
  });
});
