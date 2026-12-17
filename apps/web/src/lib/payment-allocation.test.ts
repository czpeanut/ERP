import { describe, expect, it } from 'vitest';
import { autoAllocate, checkAllocations } from './payment-allocation';

const a = { id: 'a', balanceAmount: 8800 };
const b = { id: 'b', balanceAmount: 3000 };

describe('autoAllocate', () => {
  it('依序沖帳，每張最多到未付餘額', () => {
    const r = autoAllocate(10000, [a, b]);
    expect([...r.allocations]).toEqual([
      ['a', 8800],
      ['b', 1200],
    ]);
    expect(r.unallocated).toBe(0);
  });

  it('超過的部分為預收款', () => {
    const r = autoAllocate(12000, [a, b]);
    expect(r.allocations.get('b')).toBe(3000);
    expect(r.unallocated).toBe(200);
  });
});

describe('checkAllocations', () => {
  it('合計不超過收款金額', () => {
    expect(checkAllocations(5000, [{ invoice: a, amount: 5000 }]).error).toBeNull();
    expect(checkAllocations(4000, [{ invoice: a, amount: 5000 }]).error).toBe(
      '沖帳合計不能超過收款金額',
    );
  });

  it('單張不超過未付餘額、必須是正整數', () => {
    const r = checkAllocations(20000, [
      { invoice: a, amount: 9000 },
      { invoice: b, amount: Number.NaN },
    ]);
    expect(r.rowErrors.get('a')).toBe('不能超過未付餘額');
    expect(r.rowErrors.get('b')).toBe('沖帳金額必須是正整數');
  });

  it('計算預收款', () => {
    const r = checkAllocations(10000, [{ invoice: a, amount: 8800 }]);
    expect(r.unallocated).toBe(1200);
  });
});
