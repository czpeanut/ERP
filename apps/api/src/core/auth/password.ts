import { Algorithm, hash, verify } from '@node-rs/argon2';

/** argon2id 參數（OWASP 建議值：19 MiB、2 次迭代、平行度 1）。 */
const OPTIONS = {
  algorithm: Algorithm.Argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export const MIN_PASSWORD_LENGTH = 8;

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false; // 雜湊格式錯誤視為不符
  }
}

/** 帳號不存在時也做一次雜湊比對，讓回應時間與「密碼錯誤」相近，避免被用來探測帳號。 */
let dummyHash: Promise<string> | null = null;
export async function burnPasswordCheck(password: string): Promise<void> {
  dummyHash ??= hashPassword('erp-dummy-password-for-timing');
  await verifyPassword(await dummyHash, password);
}
