import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Prisma } from '@erp/db';
import { ErrorCode, toTaipeiDateString } from '@erp/shared';
import type { AuthUser } from '../common/auth/auth-user';

export const invalid = (message: string) =>
  new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, message });
export const notFound = (message: string) =>
  new NotFoundException({ code: ErrorCode.NOT_FOUND, message });
export const conflict = (message: string) =>
  new ConflictException({ code: ErrorCode.CONFLICT, message });
export const forbidden = (message: string) =>
  new ForbiddenException({ code: ErrorCode.FORBIDDEN, message });
export const unprocessable = (message: string) =>
  new UnprocessableEntityException({ code: ErrorCode.CONSTRAINT_VIOLATION, message });

const DAY_MS = 86_400_000;

/** 台北日期字串 → @db.Date 欄位。 */
export const dateOnly = (date: string) => new Date(`${date}T00:00:00.000Z`);
/** @db.Date 欄位 → 台北日期字串。 */
export const formatDate = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (date: string, days: number) =>
  formatDate(new Date(dateOnly(date).getTime() + days * DAY_MS));
export const todayTaipei = (now = new Date()) => toTaipeiDateString(now);

/** 'YYYY-MM' 加減月數。 */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}
export const monthOf = (date: string) => date.slice(0, 7);
export const monthDate = (month: string) => dateOnly(`${month}-01`);
/** 台北時間的上個月。 */
export const lastMonth = (now = new Date()) => addMonths(monthOf(todayTaipei(now)), -1);

/** 使用者擔任區主任的分校。 */
export function regionBranchIds(user: AuthUser): string[] {
  return user.roles
    .filter((r) => r.role === 'REGION_MANAGER' && r.branchId)
    .map((r) => r.branchId!);
}

/** 使用者是班主任或行政的分校。 */
export function officeBranchIds(user: AuthUser): string[] {
  return user.roles
    .filter((r) => (r.role === 'BRANCH_MANAGER' || r.role === 'STAFF') && r.branchId)
    .map((r) => r.branchId!);
}

/** 分校的班主任與行政（通知用）。 */
export async function branchOfficeUserIds(
  tx: Prisma.TransactionClient,
  branchIds: string[],
): Promise<Map<string, string[]>> {
  const rows = await tx.userBranchRole.findMany({
    where: {
      branchId: { in: branchIds },
      role: { in: ['BRANCH_MANAGER', 'STAFF'] },
      user: { active: true },
    },
    select: { branchId: true, userId: true },
  });
  const map = new Map<string, string[]>();
  for (const r of rows) map.set(r.branchId!, [...(map.get(r.branchId!) ?? []), r.userId]);
  return map;
}
