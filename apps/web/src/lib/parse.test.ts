import { describe, expect, it } from 'vitest';
import { checkInteger, parseIntegerInput } from './parse';

describe('parseIntegerInput', () => {
  it('接受整數與千分位', () => {
    expect(parseIntegerInput('12000')).toBe(12000);
    expect(parseIntegerInput(' 12,000 ')).toBe(12000);
    expect(parseIntegerInput('0')).toBe(0);
  });

  it('空字串為 null', () => {
    expect(parseIntegerInput('  ')).toBeNull();
  });

  it('小數與其他格式為 NaN', () => {
    expect(parseIntegerInput('12.5')).toBeNaN();
    expect(parseIntegerInput('1e3')).toBeNaN();
    expect(parseIntegerInput('abc')).toBeNaN();
  });
});

describe('checkInteger', () => {
  it('必填、整數、範圍', () => {
    expect(checkInteger(null, '人數', { required: true })).toBe('請輸入人數');
    expect(checkInteger(null, '人數')).toBeNull();
    expect(checkInteger(Number.NaN, '人數')).toBe('人數必須是整數');
    expect(checkInteger(0, '人數', { min: 1 })).toBe('人數不能小於 1');
    expect(checkInteger(5, '人數', { min: 1, max: 4 })).toBe('人數不能大於 4');
    expect(checkInteger(3, '人數', { min: 1 })).toBeNull();
  });
});
