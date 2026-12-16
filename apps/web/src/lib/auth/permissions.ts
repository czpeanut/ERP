import type { Role } from '@erp/shared';
import type { CurrentUser } from './types';

/** 能存取某功能的條件。roles 省略代表任何已登入使用者。 */
export interface AccessRule {
  /** 只限總部管理者 */
  hqOnly?: boolean;
  /** 在目前分校擁有其中一個角色即可（總部管理者一律可以） */
  roles?: readonly Role[];
}

export function isHqAdmin(user: CurrentUser): boolean {
  return user.roles?.some((r) => r.role === 'HQ_ADMIN') ?? false;
}

/** 使用者在指定分校的角色（不含 HQ_ADMIN）。 */
export function rolesInBranch(user: CurrentUser, branchId: string | null): Role[] {
  if (!user.roles || !branchId) return [];
  return user.roles.filter((r) => r.branchId === branchId).map((r) => r.role);
}

/**
 * 前端只用來決定「要不要顯示」；真正的權限由後端檢查。
 * 角色未知（開發模式登入）時一律顯示。
 */
export function canAccess(user: CurrentUser, branchId: string | null, rule: AccessRule): boolean {
  if (user.roles === null) return true;
  if (isHqAdmin(user)) return true;
  if (rule.hqOnly) return false;
  if (!rule.roles) return true;
  const mine = rolesInBranch(user, branchId);
  return rule.roles.some((r) => mine.includes(r));
}
