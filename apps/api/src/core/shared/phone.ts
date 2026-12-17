/** 只取電話中的數字，用來比對（`0912-345-678` 與 `0912345678` 視為相同）。 */
export function phoneDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

/** SQL 中把電話欄位轉成只剩數字（與 phoneDigits 相同規則）。 */
export const PHONE_DIGITS_SQL = (column: string) => `regexp_replace(${column}, '[^0-9]', '', 'g')`;

/** 電話搜尋欄位：至少要有 3 碼數字（只有 - 或空白會變成比對全部）。 */
export const PHONE_SEARCH_PATTERN = /^[\s-]*(?:\d[\s-]*){3,30}$/;
