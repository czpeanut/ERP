import { describe, expect, it } from 'vitest';
import { canAccess } from './permissions';
import type { CurrentUser } from './types';

const A = 'branch-a';
const B = 'branch-b';

const user = (roles: CurrentUser['roles']): CurrentUser => ({ id: 'u', name: null, roles });

describe('canAccess', () => {
  it('總部管理者可以看到所有功能', () => {
    const hq = user([{ branchId: null, role: 'HQ_ADMIN' }]);
    expect(canAccess(hq, A, { hqOnly: true })).toBe(true);
    expect(canAccess(hq, A, { roles: ['BRANCH_MANAGER'] })).toBe(true);
  });

  it('依目前分校的角色判斷', () => {
    const staff = user([
      { branchId: A, role: 'STAFF' },
      { branchId: B, role: 'TEACHER' },
    ]);
    expect(canAccess(staff, A, { roles: ['BRANCH_MANAGER', 'STAFF'] })).toBe(true);
    expect(canAccess(staff, B, { roles: ['BRANCH_MANAGER', 'STAFF'] })).toBe(false);
    expect(canAccess(staff, B, { roles: ['TEACHER'] })).toBe(true);
    expect(canAccess(staff, A, { hqOnly: true })).toBe(false);
  });

  it('沒有限制角色的功能，登入即可看到', () => {
    expect(canAccess(user([{ branchId: A, role: 'TEACHER' }]), A, {})).toBe(true);
  });

  it('角色未知（開發模式登入）時全部顯示', () => {
    expect(canAccess(user(null), A, { hqOnly: true })).toBe(true);
  });
});
