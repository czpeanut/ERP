/**
 * 帳單計算（純函式，不碰資料庫）。
 */
import { InvoiceStatus, type FeeItemKind, type InvoiceLineKind } from '@erp/db';
import { prorateByRemainingSessions, sumTwd, type Twd } from '@erp/shared';

export interface FeeItemInput {
  kind: FeeItemKind;
  name: string;
  amount: Twd;
  prorate: boolean;
}

export interface LineDraft {
  kind: InvoiceLineKind;
  description: string;
  amount: Twd;
}

/**
 * 依收費方案的項目產生帳單明細。
 * 插班（startSessionSeq > 1）時，`prorate = true` 的項目依剩餘堂數比例計算、四捨五入到元；
 * `prorate = false` 的項目收全額。
 *
 * 剩餘堂數 = totalSessions − startSessionSeq + 1（例如 12 堂從第 5 堂起 → 8 堂）。
 */
export function buildInvoiceLines(
  items: readonly FeeItemInput[],
  startSessionSeq: number,
  totalSessions: number,
): LineDraft[] {
  if (!Number.isInteger(startSessionSeq) || startSessionSeq < 1) {
    throw new RangeError('startSessionSeq 必須是正整數');
  }
  if (startSessionSeq > totalSessions) {
    throw new RangeError('startSessionSeq 不可大於總堂數');
  }
  const remaining = totalSessions - startSessionSeq + 1;
  const midTerm = startSessionSeq > 1;
  return items.map((item) => {
    if (midTerm && item.prorate) {
      return {
        kind: item.kind,
        description: `${item.name}（插班：第 ${startSessionSeq} 堂起，${remaining}/${totalSessions} 堂）`,
        amount: prorateByRemainingSessions(item.amount, remaining, totalSessions),
      };
    }
    return { kind: item.kind, description: item.name, amount: item.amount };
  });
}

export function sumLines(lines: readonly { amount: Twd }[]): Twd {
  return sumTwd(lines.map((l) => l.amount));
}

export interface InvoiceBalanceInput {
  status: InvoiceStatus;
  totalAmount: Twd;
  /** 已核准的調整單加總（正數加收、負數減收）。 */
  approvedAdjustments: Twd;
  /** 所有沖帳（含沖正的負數沖帳）加總。 */
  allocated: Twd;
}

export interface InvoiceBalance {
  /** 應收 = totalAmount + 已核准調整 */
  dueAmount: Twd;
  paidAmount: Twd;
  /** 未付餘額 = 應收 − 已收（作廢的帳單為 0） */
  balanceAmount: Twd;
  status: InvoiceStatus;
}

/**
 * 由明細、調整單、沖帳推導帳單狀態。`Invoice.status` 只是這個結果的快取。
 * - VOID 保持 VOID
 * - 已收 ≥ 應收 → PAID（應收為 0 的帳單也是 PAID）
 * - 已收 > 0 → PARTIALLY_PAID
 * - 否則 OPEN
 */
export function computeBalance(input: InvoiceBalanceInput): InvoiceBalance {
  const dueAmount = input.totalAmount + input.approvedAdjustments;
  const paidAmount = input.allocated;
  if (input.status === InvoiceStatus.VOID) {
    return { dueAmount, paidAmount, balanceAmount: 0, status: InvoiceStatus.VOID };
  }
  const status =
    paidAmount >= dueAmount
      ? InvoiceStatus.PAID
      : paidAmount > 0
        ? InvoiceStatus.PARTIALLY_PAID
        : InvoiceStatus.OPEN;
  return { dueAmount, paidAmount, balanceAmount: dueAmount - paidAmount, status };
}
