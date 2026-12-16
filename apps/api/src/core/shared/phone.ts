/** 只取電話中的數字，用來比對（`0912-345-678` 與 `0912345678` 視為相同）。 */
export function phoneDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

/** SQL 中把電話欄位轉成只剩數字（與 phoneDigits 相同規則）。 */
export const PHONE_DIGITS_SQL = (column: string) => `regexp_replace(${column}, '[^0-9]', '', 'g')`;
