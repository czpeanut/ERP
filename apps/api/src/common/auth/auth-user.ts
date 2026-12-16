import type { Role } from '@erp/shared';

export interface BranchRole {
  /** null 只會出現在 HQ_ADMIN，代表所有分校。 */
  branchId: string | null;
  role: Role;
}

/** 已登入的使用者，由 AuthenticationGuard 放到 request.user。 */
export interface AuthUser {
  id: string;
  name: string;
  roles: BranchRole[];
}

export function isHqAdmin(user: AuthUser): boolean {
  return user.roles.some((r) => r.role === 'HQ_ADMIN');
}

/** 使用者在指定分校擁有的角色（不含 HQ_ADMIN）。 */
export function rolesInBranch(user: AuthUser, branchId: string): Role[] {
  return user.roles.filter((r) => r.branchId === branchId).map((r) => r.role);
}
