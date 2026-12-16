/**
 * 金額工具。
 *
 * 規則（全系統一致，見 docs/DEVELOPMENT_PLAN.md §6.2）：
 * - 金額一律是「新台幣元」的整數，不使用浮點數儲存或累加。
 * - 需要比例計算時（插班、退費），只在最後一步四捨五入到元。
 */

/** 新台幣金額（元，整數）。用型別名稱提醒呼叫端這是整數金額。 */
export type Twd = number;

export class MoneyError extends Error {
  override name = 'MoneyError';
}

export function assertTwd(amount: number, label = 'amount'): asserts amount is Twd {
  if (!Number.isSafeInteger(amount)) {
    throw new MoneyError(`${label} 必須是整數元，收到 ${amount}`);
  }
}

/**
 * a × numerator ÷ denominator，四捨五入到元（.5 進位；負數依絕對值處理）。
 * 全程用整數運算，避免 3333.5 這類值因浮點誤差被捨去。
 */
export function mulDivRoundHalfUp(a: Twd, numerator: number, denominator: number): Twd {
  assertTwd(a, 'a');
  assertTwd(numerator, 'numerator');
  assertTwd(denominator, 'denominator');
  if (denominator <= 0) throw new MoneyError('denominator 必須大於 0');
  const negative = a < 0 !== numerator < 0 && a !== 0 && numerator !== 0;
  const product = BigInt(Math.abs(a)) * BigInt(Math.abs(numerator));
  const d = BigInt(denominator);
  const rounded = Number((product * 2n + d) / (2n * d));
  return negative ? -rounded : rounded;
}

/**
 * 插班學費：依剩餘堂數比例計算，四捨五入到元。
 * @param termFee 整期學費
 * @param remainingSessions 插班當下起算的剩餘堂數
 * @param totalSessions 整期總堂數
 */
export function prorateByRemainingSessions(
  termFee: Twd,
  remainingSessions: number,
  totalSessions: number,
): Twd {
  if (termFee < 0) throw new MoneyError('termFee 不可為負數');
  if (remainingSessions < 0 || remainingSessions > totalSessions) {
    throw new MoneyError('remainingSessions 必須介於 0 與 totalSessions 之間');
  }
  return mulDivRoundHalfUp(termFee, remainingSessions, totalSessions);
}

/** 依比例（萬分比，例如 90% = 9000）計算金額，四捨五入到元。 */
export function applyBasisPoints(amount: Twd, basisPoints: number): Twd {
  return mulDivRoundHalfUp(amount, basisPoints, 10_000);
}

export function sumTwd(amounts: readonly Twd[]): Twd {
  return amounts.reduce((acc, x) => {
    assertTwd(x);
    return acc + x;
  }, 0);
}

/** 顯示用格式，例如 12345 → "NT$12,345"。 */
export function formatTwd(amount: Twd): string {
  assertTwd(amount);
  const sign = amount < 0 ? '-' : '';
  return `${sign}NT$${Math.abs(amount).toLocaleString('en-US')}`;
}
