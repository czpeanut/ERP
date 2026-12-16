import { Prisma } from '@erp/db';
import { toTaipeiDateString } from '@erp/shared';

/**
 * 自動產生學號：`S` + 西元年（台北時間）+ 5 位流水號，例如 `S202700001`。
 * 每年從 00001 重新起算。以 transaction-level advisory lock 序列化取號，同時建立不會重複。
 * 資料轉移帶入的舊學號不符合此格式時不影響流水號。
 */
export async function nextStudentCode(
  tx: Prisma.TransactionClient,
  now: Date = new Date(),
): Promise<string> {
  const prefix = `S${toTaipeiDateString(now).slice(0, 4)}`;
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('erp:student_code'))::text AS locked`;
  const rows = await tx.$queryRaw<{ code: string }[]>`
    SELECT code FROM students WHERE code ~ ${`^${prefix}[0-9]{5}$`}
    ORDER BY code DESC LIMIT 1`;
  const last = rows[0] ? Number(rows[0].code.slice(prefix.length)) : 0;
  if (last >= 99_999) throw new Error(`學號流水號已用完：${prefix}`);
  return `${prefix}${String(last + 1).padStart(5, '0')}`;
}
