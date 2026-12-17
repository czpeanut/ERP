import type { components } from '@/api/schema';

/** 目前登入的使用者與各分校角色（`GET /auth/me`）。 */
export type CurrentUser = components['schemas']['MeDto'];
export type BranchRole = components['schemas']['MeRoleDto'];
