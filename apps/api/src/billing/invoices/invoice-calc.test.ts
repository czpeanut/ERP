import { describe, expect, it } from 'vitest';
import { buildInvoiceLines, computeBalance, sumLines } from './invoice-calc';
import { formatInvoiceNumber } from './invoice-number';

const tuition = { kind: 'TUITION', name: '學費', amount: 10000, prorate: true } as const;
const material = { kind: 'MATERIAL', name: '教材費', amount: 800, prorate: false } as const;

describe('buildInvoiceLines', () => {
  it('從第 1 堂開始：全額', () => {
    const lines = buildInvoiceLines([tuition, material], 1, 12);
    expect(lines).toEqual([
      { kind: 'TUITION', description: '學費', amount: 10000 },
      { kind: 'MATERIAL', description: '教材費', amount: 800 },
    ]);
    expect(sumLines(lines)).toBe(10800);
  });

  it('12 堂插班從第 5 堂起、學費 10,000 → 6,667；教材費不按比例收全額', () => {
    const lines = buildInvoiceLines([tuition, material], 5, 12);
    expect(lines).toEqual([
      { kind: 'TUITION', description: '學費（插班：第 5 堂起，8/12 堂）', amount: 6667 },
      { kind: 'MATERIAL', description: '教材費', amount: 800 },
    ]);
    expect(sumLines(lines)).toBe(7467);
  });

  it('零頭四捨五入到元（.5 進位）', () => {
    // 10001 × 6 / 12 = 5000.5 → 5001
    expect(buildInvoiceLines([{ ...tuition, amount: 10001 }], 7, 12)[0]?.amount).toBe(5001);
    // 10000 × 7 / 12 = 5833.33 → 5833
    expect(buildInvoiceLines([tuition], 6, 12)[0]?.amount).toBe(5833);
  });

  it('最後一堂插班：剩 1 堂', () => {
    expect(buildInvoiceLines([{ ...tuition, amount: 12000 }], 12, 12)[0]?.amount).toBe(1000);
  });

  it('不合法的起始堂數', () => {
    expect(() => buildInvoiceLines([tuition], 0, 12)).toThrow(RangeError);
    expect(() => buildInvoiceLines([tuition], 13, 12)).toThrow(RangeError);
  });
});

describe('computeBalance', () => {
  const base = { status: 'OPEN', totalAmount: 1000, approvedAdjustments: 0, allocated: 0 } as const;

  it('OPEN → PARTIALLY_PAID → PAID', () => {
    expect(computeBalance(base)).toMatchObject({ status: 'OPEN', balanceAmount: 1000 });
    expect(computeBalance({ ...base, allocated: 400 })).toMatchObject({
      status: 'PARTIALLY_PAID',
      paidAmount: 400,
      balanceAmount: 600,
    });
    expect(computeBalance({ ...base, allocated: 1000 })).toMatchObject({
      status: 'PAID',
      balanceAmount: 0,
    });
  });

  it('沖正後回復；調整單計入應收', () => {
    expect(computeBalance({ ...base, status: 'PAID', allocated: 0 }).status).toBe('OPEN');
    expect(computeBalance({ ...base, allocated: 1000, approvedAdjustments: 200 })).toMatchObject({
      status: 'PARTIALLY_PAID',
      dueAmount: 1200,
      balanceAmount: 200,
    });
    expect(computeBalance({ ...base, allocated: 800, approvedAdjustments: -200 }).status).toBe(
      'PAID',
    );
  });

  it('作廢的帳單維持 VOID、餘額 0', () => {
    expect(computeBalance({ ...base, status: 'VOID' })).toMatchObject({
      status: 'VOID',
      balanceAmount: 0,
    });
  });
});

describe('formatInvoiceNumber', () => {
  it('INV-<年度>-<6 位流水號>', () => {
    expect(formatInvoiceNumber(2027, 123)).toBe('INV-2027-000123');
  });
});
