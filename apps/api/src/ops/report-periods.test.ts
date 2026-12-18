import { describe, expect, it } from 'vitest';
import {
  isPeriodStart,
  lastYearPeriod,
  periodContaining,
  periodEnd,
  recentPeriods,
  shiftPeriod,
} from './report-periods';

const weekly = { period: 'WEEKLY' as const, startDate: '2027-01-04' };
const monthly = { period: 'MONTHLY' as const, startDate: '2027-01-15' };

describe('回報期別', () => {
  it('週報：起始日起每 7 天一期', () => {
    expect(periodContaining(weekly, '2027-01-03')).toBeNull();
    expect(periodContaining(weekly, '2027-01-04')).toBe('2027-01-04');
    expect(periodContaining(weekly, '2027-01-10')).toBe('2027-01-04');
    expect(periodContaining(weekly, '2027-01-11')).toBe('2027-01-11');
    expect(periodEnd(weekly, '2027-01-04')).toBe('2027-01-10');
    expect(isPeriodStart(weekly, '2027-01-12')).toBe(false);
    expect(lastYearPeriod(weekly, '2028-01-03')).toBe('2027-01-04');
  });

  it('月報：每月 1 日，第一期為起始日所在月份', () => {
    expect(periodContaining(monthly, '2027-01-02')).toBe('2027-01-01');
    expect(periodContaining(monthly, '2026-12-31')).toBeNull();
    expect(periodEnd(monthly, '2027-02-01')).toBe('2027-02-28');
    expect(shiftPeriod(monthly, '2027-01-01', -1)).toBe('2026-12-01');
    expect(lastYearPeriod(monthly, '2028-03-01')).toBe('2027-03-01');
  });

  it('最近幾期不早於第一期', () => {
    expect(recentPeriods(weekly, '2027-01-18')).toEqual(['2027-01-18', '2027-01-11', '2027-01-04']);
    expect(recentPeriods(monthly, '2027-12-01', 3)).toEqual([
      '2027-12-01',
      '2027-11-01',
      '2027-10-01',
    ]);
  });
});
