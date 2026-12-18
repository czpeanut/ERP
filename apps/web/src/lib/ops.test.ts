import { describe, expect, it } from 'vitest';
import { addMonths, diffText, dueState, monthLabel, taipeiIso } from './ops';

describe('任務與回報的小工具', () => {
  it('台北時間轉 ISO', () => {
    expect(taipeiIso('2027-10-31', '23:59')).toBe('2027-10-31T23:59:00+08:00');
  });
  it('月份加減與標籤', () => {
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(addMonths('2027-12', 1)).toBe('2028-01');
    expect(monthLabel('2027-03')).toBe('2027 年 3 月');
  });
  it('差異文字', () => {
    expect(diffText(12, 10)).toBe('+2');
    expect(diffText(8, 10)).toBe('−2');
    expect(diffText(10, 10)).toBe('±0');
    expect(diffText(10, null)).toBeNull();
  });
  it('截止狀態', () => {
    const now = Date.parse('2027-10-01T00:00:00Z');
    expect(dueState('2027-10-05T00:00:00Z', null, now)).toBe('soon');
    expect(dueState('2027-12-05T00:00:00Z', null, now)).toBe('later');
    expect(dueState('2027-09-05T00:00:00Z', null, now)).toBe('overdue');
    expect(dueState('2027-09-05T00:00:00Z', '2027-09-01T00:00:00Z', now)).toBe('done');
  });
});
