import { describe, expect, it } from 'vitest';
import { amountInWords } from './amount-in-words';

describe('amountInWords', () => {
  it.each([
    [0, '零元整'],
    [5, '伍元整'],
    [10, '壹拾元整'],
    [1010, '壹仟零壹拾元整'],
    [12345, '壹萬貳仟參佰肆拾伍元整'],
    [10005, '壹萬零伍元整'],
    [100500, '壹拾萬零伍佰元整'],
    [1000000, '壹佰萬元整'],
    [6667, '陸仟陸佰陸拾柒元整'],
    [100000001, '壹億零壹元整'],
    [100_000_000, '壹億元整'],
    [120030400, '壹億貳仟零參萬零肆佰元整'],
    [-500, '負伍佰元整'],
  ])('%i → %s', (amount, words) => {
    expect(amountInWords(amount)).toBe(words);
  });

  it('拒絕非整數', () => {
    expect(() => amountInWords(1.5)).toThrow();
  });
});
