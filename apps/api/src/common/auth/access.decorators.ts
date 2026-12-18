import {
  applyDecorators,
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import { ApiDefaultResponse, ApiHeader, ApiSecurity } from '@nestjs/swagger';
import { BRANCH_HEADER, TEAM_HEADER, VENDOR_HEADER, type Role } from '@erp/shared';
import { ErrorResponseDto } from '../http/error-response.dto';
import type { AuthUser } from './auth-user';

/** 每個 API 的 OpenAPI 都宣告錯誤回應格式。 */
const ApiErrors = () =>
  ApiDefaultResponse({
    type: ErrorResponseDto,
    description: '錯誤（格式見 docs/api-conventions.md）',
  });

/**
 * 每個 API 都必須宣告存取方式，否則應用程式啟動時直接失敗（見 AccessDeclarationCheck）。
 * 這是「預設拒絕」：多個 Agent 平行開發時，忘了加權限的 API 不會意外對外開放。
 */
export const ACCESS_KEY = 'erp:access';

export type AccessRule =
  | { kind: 'public' }
  | { kind: 'authenticated' }
  | { kind: 'hq' }
  | { kind: 'branch'; roles: Role[] }
  | { kind: 'team' }
  | { kind: 'vendor' };

/** 不需登入，例如健康檢查。 */
export const Public = () =>
  applyDecorators(SetMetadata(ACCESS_KEY, { kind: 'public' } satisfies AccessRule), ApiErrors());

/** 需登入，但不限分校，例如「我可以進入哪些分校」。 */
export const Authenticated = () =>
  applyDecorators(
    SetMetadata(ACCESS_KEY, { kind: 'authenticated' } satisfies AccessRule),
    ApiSecurity('session'),
    ApiErrors(),
  );

/** 只有總部管理者可用，例如跨分校報表、新增分校。 */
export const HqOnly = () =>
  applyDecorators(
    SetMetadata(ACCESS_KEY, { kind: 'hq' } satisfies AccessRule),
    ApiSecurity('session'),
    ApiErrors(),
  );

/**
 * 分校層級的 API。請求必須帶 x-branch-id 標頭，且使用者在該分校擁有指定角色之一
 * （未指定角色表示該分校的任何角色皆可）。總部管理者可進入所有分校。
 * Handler 以 @CurrentBranch() 取得已驗證的分校 ID，所有查詢都必須用它過濾。
 */
export const BranchScoped = (...roles: Role[]) =>
  applyDecorators(
    SetMetadata(ACCESS_KEY, { kind: 'branch', roles } satisfies AccessRule),
    ApiSecurity('session'),
    ApiErrors(),
    ApiHeader({ name: BRANCH_HEADER, required: true, description: '目前操作的分校 ID' }),
  );

/**
 * 團隊層級的 API（團隊負責人管理自己的團隊）。請求必須帶 x-team-id 標頭，且使用者是該團隊的負責人；
 * 總部管理者可進入所有團隊。Handler 以 @CurrentTeam() 取得已驗證的團隊 ID，所有查詢都必須用它過濾。
 */
export const TeamScoped = () =>
  applyDecorators(
    SetMetadata(ACCESS_KEY, { kind: 'team' } satisfies AccessRule),
    ApiSecurity('session'),
    ApiErrors(),
    ApiHeader({ name: TEAM_HEADER, required: true, description: '目前操作的團隊 ID' }),
  );

/**
 * 廠商入口的 API。廠商帳號（User.vendorId）只能看到自己的廠商；
 * 總部管理者可帶 x-vendor-id 標頭檢視任一廠商。Handler 以 @CurrentVendor() 取得廠商 ID。
 */
export const VendorScoped = () =>
  applyDecorators(
    SetMetadata(ACCESS_KEY, { kind: 'vendor' } satisfies AccessRule),
    ApiSecurity('session'),
    ApiErrors(),
    ApiHeader({ name: VENDOR_HEADER, required: false, description: '總部檢視時指定廠商 ID' }),
  );

export interface ErpRequest {
  user?: AuthUser;
  branchId?: string;
  teamId?: string;
  vendorId?: string;
  headers: Record<string, string | string[] | undefined>;
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const user = ctx.switchToHttp().getRequest<ErpRequest>().user;
  if (!user) throw new Error('CurrentUser 只能用在需要登入的 API');
  return user;
});

export const CurrentTeam = createParamDecorator((_: unknown, ctx: ExecutionContext): string => {
  const teamId = ctx.switchToHttp().getRequest<ErpRequest>().teamId;
  if (!teamId) throw new Error('CurrentTeam 只能用在 @TeamScoped() 的 API');
  return teamId;
});

export const CurrentBranch = createParamDecorator((_: unknown, ctx: ExecutionContext): string => {
  const branchId = ctx.switchToHttp().getRequest<ErpRequest>().branchId;
  if (!branchId) throw new Error('CurrentBranch 只能用在 @BranchScoped() 的 API');
  return branchId;
});

export const CurrentVendor = createParamDecorator((_: unknown, ctx: ExecutionContext): string => {
  const vendorId = ctx.switchToHttp().getRequest<ErpRequest>().vendorId;
  if (!vendorId) throw new Error('CurrentVendor 只能用在 @VendorScoped() 的 API');
  return vendorId;
});
