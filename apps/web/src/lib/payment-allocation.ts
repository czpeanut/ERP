/**
 * 收款沖帳的前端計算（整數元）。後端仍會再驗證一次。
 */
export interface OpenInvoice {
  id: string;
  balanceAmount: number;
}

/** 收款金額依序沖到選取的帳單（每張最多沖到未付餘額），剩下的為預收款。 */
export function autoAllocate(
  amount: number,
  invoices: readonly OpenInvoice[],
): { allocations: Map<string, number>; unallocated: number } {
  const allocations = new Map<string, number>();
  let left = Math.max(0, amount);
  for (const inv of invoices) {
    const take = Math.min(left, inv.balanceAmount);
    allocations.set(inv.id, take);
    left -= take;
  }
  return { allocations, unallocated: left };
}

export interface AllocationCheck {
  total: number;
  unallocated: number;
  /** 帳單 ID → 錯誤訊息 */
  rowErrors: Map<string, string>;
  error: string | null;
}

/** 驗證沖帳金額：每張不可超過未付餘額、合計不可超過收款金額。 */
export function checkAllocations(
  amount: number | null,
  rows: readonly { invoice: OpenInvoice; amount: number | null }[],
): AllocationCheck {
  const rowErrors = new Map<string, string>();
  let total = 0;
  for (const { invoice, amount: a } of rows) {
    if (a === null) continue;
    if (Number.isNaN(a) || a <= 0) rowErrors.set(invoice.id, '沖帳金額必須是正整數');
    else if (a > invoice.balanceAmount) rowErrors.set(invoice.id, '不能超過未付餘額');
    else total += a;
  }
  let error: string | null = null;
  if (amount === null) error = '請輸入收款金額';
  else if (Number.isNaN(amount) || amount <= 0) error = '收款金額必須是正整數';
  else if (total > amount) error = '沖帳合計不能超過收款金額';
  return {
    total,
    unallocated: amount && !Number.isNaN(amount) ? amount - total : 0,
    rowErrors,
    error,
  };
}
