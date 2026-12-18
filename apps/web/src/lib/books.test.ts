import { describe, expect, it } from 'vitest';
import { currentTerm, nextTerm, previousTerm, termLabel, termOptions } from './books';

describe('學期代碼', () => {
  it('依月份判斷目前學期', () => {
    expect(currentTerm(new Date(2027, 0, 15))).toBe('2026F');
    expect(currentTerm(new Date(2027, 1, 1))).toBe('2027S');
    expect(currentTerm(new Date(2027, 7, 1))).toBe('2027F');
  });
  it('前後學期與選項', () => {
    expect(nextTerm('2027S')).toBe('2027F');
    expect(nextTerm('2027F')).toBe('2028S');
    expect(previousTerm('2027S')).toBe('2026F');
    expect(termOptions(new Date(2026, 11, 18))).toEqual(['2026S', '2026F', '2027S', '2027F']);
    expect(termLabel('2027F')).toBe('2027 秋季');
  });
});
