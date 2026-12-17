import { describe, expect, it } from 'vitest';
import { previewInvoiceLines } from './invoice-preview';

const items = [
  { name: '學費', amount: 12000, prorate: true },
  { name: '教材費', amount: 800, prorate: false },
];

describe('previewInvoiceLines', () => {
  it('從第 1 堂開始收全額', () => {
    const r = previewInvoiceLines(items, 1, 12);
    expect(r.lines.map((l) => l.amount)).toEqual([12000, 800]);
    expect(r.total).toBe(12800);
    expect(r.remaining).toBe(12);
  });

  it('插班：學費依剩餘堂數比例，教材費全額', () => {
    // 12 堂從第 5 堂起 → 剩 8 堂；12000 × 8 / 12 = 8000
    const r = previewInvoiceLines(items, 5, 12);
    expect(r.lines.map((l) => [l.amount, l.prorated])).toEqual([
      [8000, true],
      [800, false],
    ]);
    expect(r.total).toBe(8800);
  });

  it('零頭四捨五入到元（3333.5 → 3334）', () => {
    const r = previewInvoiceLines([{ name: '學費', amount: 6667, prorate: true }], 2, 2);
    expect(r.lines[0].amount).toBe(3334);
  });

  it('堂次超出範圍', () => {
    expect(() => previewInvoiceLines(items, 13, 12)).toThrow(RangeError);
    expect(() => previewInvoiceLines(items, 0, 12)).toThrow(RangeError);
  });
});
