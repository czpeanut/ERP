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

/** 行政、主任、總部可維護所有老師；老師本人只能維護自己的資料。 */
export function assertCanManageTeacher(
  user: AuthUser,
  branchId: string,
  teacher: { userId: string | null },
): void {
  if (canManageTeachers(user, branchId)) return;
  if (teacher.userId !== null && teacher.userId === user.id) return;
  throw new ForbiddenException({
    code: ErrorCode.FORBIDDEN,
    message: '只能維護自己的可授課時段',
  });
}
