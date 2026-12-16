import { describe, expect, it } from 'vitest';
import {
  applyBasisPoints,
  formatTwd,
  MoneyError,
  mulDivRoundHalfUp,
  prorateByRemainingSessions,
  sumTwd,
} from './index';

describe('mulDivRoundHalfUp', () => {
  it('四捨五入到元', () => {
    expect(mulDivRoundHalfUp(10000, 1, 3)).toBe(3333); // 3333.33
    expect(mulDivRoundHalfUp(10000, 2, 3)).toBe(6667); // 6666.67
    expect(mulDivRoundHalfUp(6667, 1, 2)).toBe(3334); // 3333.5 → 進位
  });

  it('負數依絕對值四捨五入', () => {
    expect(mulDivRoundHalfUp(-6667, 1, 2)).toBe(-3334);
  });

  it('拒絕非整數與不合法分母', () => {
    expect(() => mulDivRoundHalfUp(100.5, 1, 2)).toThrow(MoneyError);
    expect(() => mulDivRoundHalfUp(100, 1, 0)).toThrow(MoneyError);
  });
});

describe('prorateByRemainingSessions', () => {
  it('依剩餘堂數比例計費', () => {
    expect(prorateByRemainingSessions(12000, 8, 12)).toBe(8000);
    expect(prorateByRemainingSessions(10000, 7, 12)).toBe(5833); // 5833.33
    expect(prorateByRemainingSessions(10001, 6, 12)).toBe(5001); // 5000.5 → 進位
  });

  it('邊界值', () => {
    expect(prorateByRemainingSessions(12000, 12, 12)).toBe(12000);
    expect(prorateByRemainingSessions(12000, 0, 12)).toBe(0);
    expect(() => prorateByRemainingSessions(12000, 13, 12)).toThrow(MoneyError);
  });
});

describe('其他工具', () => {
  it('applyBasisPoints：退費 90%', () => {
    expect(applyBasisPoints(12345, 9000)).toBe(11111); // 11110.5 → 進位
  });

  it('sumTwd 與 formatTwd', () => {
    expect(sumTwd([100, 200, -50])).toBe(250);
    expect(formatTwd(1234567)).toBe('NT$1,234,567');
    expect(formatTwd(-500)).toBe('-NT$500');
  });
});
