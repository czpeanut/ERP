import { prorateByRemainingSessions, sumTwd } from '@erp/shared';

/**
 * 報名帳單預覽。規則與後端 apps/api/src/billing/invoices/invoice-calc.ts 的 buildInvoiceLines 相同：
 * 插班（第 2 堂以後開始）時，`prorate` 的項目依剩餘堂數比例計算、四捨五入到元；其他項目收全額。
 * 實際金額以後端開立的帳單為準，這裡只給報名前參考。
 */
export interface PreviewItem {
  name: string;
  amount: number;
  prorate: boolean;
}

export interface PreviewLine {
  name: string;
  /** 整期金額 */
  fullAmount: number;
  /** 本次應收 */
  amount: number;
  prorated: boolean;
}

export function previewInvoiceLines(
  items: readonly PreviewItem[],
  startSessionSeq: number,
  totalSessions: number,
): { lines: PreviewLine[]; total: number; remaining: number } {
  if (
    !Number.isInteger(startSessionSeq) ||
    startSessionSeq < 1 ||
    startSessionSeq > totalSessions
  ) {
    throw new RangeError('開始堂次必須介於 1 與總堂數之間');
  }
  const remaining = totalSessions - startSessionSeq + 1;
  const midTerm = startSessionSeq > 1;
  const lines = items.map((item) => {
    const prorated = midTerm && item.prorate;
    return {
      name: item.name,
      fullAmount: item.amount,
      amount: prorated
        ? prorateByRemainingSessions(item.amount, remaining, totalSessions)
        : item.amount,
      prorated,
    };
  });
  return { lines, total: sumTwd(lines.map((l) => l.amount)), remaining };
}
