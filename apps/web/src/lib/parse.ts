/**
 * 表單輸入的數字解析。金額與數量一律是整數：不接受小數點、科學記號或千分位以外的符號。
 */

/** "12,000" → 12000；空字串 → null；非整數 → NaN（由表單顯示錯誤）。 */
export function parseIntegerInput(text: string): number | null {
  const s = text.trim().replaceAll(',', '');
  if (s === '') return null;
  if (!/^-?\d+$/.test(s)) return Number.NaN;
  const n = Number.parseInt(s, 10);
  return Number.isSafeInteger(n) ? n : Number.NaN;
}

/** 驗證整數欄位，回傳錯誤訊息；沒問題回傳 null。 */
export function checkInteger(
  value: number | null,
  label: string,
  opts: { required?: boolean; min?: number; max?: number } = {},
): string | null {
  if (value === null) return opts.required ? `請輸入${label}` : null;
  if (Number.isNaN(value)) return `${label}必須是整數`;
  if (opts.min !== undefined && value < opts.min) return `${label}不能小於 ${opts.min}`;
  if (opts.max !== undefined && value > opts.max) return `${label}不能大於 ${opts.max}`;
  return null;
}
