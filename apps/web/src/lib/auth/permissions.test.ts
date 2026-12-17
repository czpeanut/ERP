import { describe, expect, it } from 'vitest';
import { canAccess } from './permissions';
import type { CurrentUser } from './types';

const A = 'branch-a';
const B = 'branch-b';

const user = (roles: Omit<CurrentUser['roles'][number], 'branchName'>[]): CurrentUser => ({
  id: 'u',
  name: '測試',
  email: 'u@example.com',
  roles: roles.map((r) => ({ ...r, branchName: null })),
});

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

  it('不綁分校的角色（團隊負責人）：有該角色才看得到，與目前分校無關', () => {
    const leader = user([
      { branchId: null, role: 'TEAM_LEADER' },
      { branchId: A, role: 'TEACHER' },
    ]);
    expect(canAccess(leader, A, { globalRoles: ['TEAM_LEADER'] })).toBe(true);
    expect(canAccess(leader, B, { globalRoles: ['TEAM_LEADER'] })).toBe(true);
    const teacher = user([{ branchId: A, role: 'TEACHER' }]);
    expect(canAccess(teacher, A, { globalRoles: ['TEAM_LEADER'] })).toBe(false);
  });

  it('沒有任何角色時看不到有角色限制的功能', () => {
    expect(canAccess(user([]), A, { roles: ['STAFF'] })).toBe(false);
  });
});
