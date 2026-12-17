/**
 * 金額大寫（收據用），例如 12345 → 「壹萬貳仟參佰肆拾伍元整」、10005 → 「壹萬零伍元整」。
 * 只處理整數元（本系統金額一律為整數元）。
 */
import { assertTwd, type Twd } from '@erp/shared';

const DIGITS = ['零', '壹', '貳', '參', '肆', '伍', '陸', '柒', '捌', '玖'];
const SMALL_UNITS = ['', '拾', '佰', '仟'];
const BIG_UNITS = ['', '萬', '億', '兆'];

/** 1–9999 的大寫（不含前導的「零」）。 */
function group(n: number): string {
  let out = '';
  let pendingZero = false;
  for (let i = 3; i >= 0; i -= 1) {
    const d = Math.floor(n / 10 ** i) % 10;
    if (d === 0) {
      if (out !== '') pendingZero = true;
      continue;
    }
    if (pendingZero) {
      out += '零';
      pendingZero = false;
    }
    out += DIGITS[d]! + SMALL_UNITS[i]!;
  }
  return out;
}

export function amountInWords(amount: Twd): string {
  assertTwd(amount);
  if (amount === 0) return '零元整';
  const negative = amount < 0;
  let rest = Math.abs(amount);

  const groups: number[] = [];
  while (rest > 0) {
    groups.push(rest % 10_000);
    rest = Math.floor(rest / 10_000);
  }
  if (groups.length > BIG_UNITS.length) throw new RangeError('金額過大');

  let out = '';
  let pendingZero = false;
  for (let i = groups.length - 1; i >= 0; i -= 1) {
    const g = groups[i]!;
    if (g === 0) {
      if (out !== '') pendingZero = true;
      continue;
    }
    // 上一組有值、而這一組不足四位（例如 1,0005）或中間整組為零時補「零」
    if (out !== '' && (pendingZero || g < 1000)) out += '零';
    pendingZero = false;
    out += group(g) + BIG_UNITS[i]!;
  }
  return `${negative ? '負' : ''}${out}元整`;
}
