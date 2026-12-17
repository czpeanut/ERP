import { ForbiddenException } from '@nestjs/common';
import { ErrorCode } from '@erp/shared';
import { type AuthUser, isHqAdmin, rolesInBranch } from '../../common/auth/auth-user';

/**
 * 老師資料是全公司共用的。分校權限（使用者能否進入 x-branch-id 的分校）已由 AccessGuard 檢查，
 * 這裡只判斷「在這個分校的角色能不能維護所有老師的資料」。
 */
export function canManageTeachers(user: AuthUser, branchId: string): boolean {
  if (isHqAdmin(user)) return true;
  return rolesInBranch(user, branchId).some((r) => r === 'BRANCH_MANAGER' || r === 'STAFF');
}

/**
 * 使用者可以異動老師的哪些可授課時段：
 * - `all`：總部管理者，或老師本人（自己的時段不分分校）。
 * - `branch`：分校主任、行政只能異動「任何分校」（branchId = null）或目前分校的時段。
 */
export type TeacherWriteScope = { kind: 'all' } | { kind: 'branch'; branchId: string };

/** 行政、主任、總部可維護所有老師；老師本人只能維護自己的資料。沒有權限時丟 403。 */
export function teacherWriteScope(
  user: AuthUser,
  branchId: string,
  teacher: { userId: string | null },
): TeacherWriteScope {
  if (isHqAdmin(user)) return { kind: 'all' };
  if (teacher.userId !== null && teacher.userId === user.id) return { kind: 'all' };
  if (canManageTeachers(user, branchId)) return { kind: 'branch', branchId };
  throw new ForbiddenException({
    code: ErrorCode.FORBIDDEN,
    message: '只能維護自己的可授課時段',
  });
}
