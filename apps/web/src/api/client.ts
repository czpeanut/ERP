import createClient, { type Middleware } from 'openapi-fetch';
import { BRANCH_HEADER } from '@erp/shared';
import type { paths } from './schema';
import { requestContext } from './request-context';

/**
 * API 位址：
 * - 瀏覽器端用 NEXT_PUBLIC_API_URL（建置時寫入）。
 * - 伺服器端元件優先用 API_INTERNAL_URL（執行時讀取，例如容器內的 http://api:3001）。
 */
const baseUrl =
  (typeof window === 'undefined' ? process.env.API_INTERNAL_URL : undefined) ??
  process.env.NEXT_PUBLIC_API_URL ??
  'http://localhost:3001';

/** 開發用登入標頭，對應 apps/api/src/common/auth/authentication.service.ts。 */
export const DEV_USER_HEADER = 'x-dev-user-id';

// ---- 型別：x-branch-id 由 middleware 自動帶入，呼叫端不必（也不應）手動傳 ----

type WithoutBranchHeader<H> = Omit<H, typeof BRANCH_HEADER> & { [BRANCH_HEADER]?: string };

type StripBranchFromParams<P> = P extends { header: infer H }
  ? Omit<P, 'header'> & { header?: WithoutBranchHeader<H> }
  : P extends { header?: infer H }
    ? Omit<P, 'header'> & { header?: WithoutBranchHeader<NonNullable<H>> }
    : P;

type StripBranchFromOperation<O> = O extends { parameters: infer P }
  ? Omit<O, 'parameters'> & { parameters: StripBranchFromParams<P> }
  : O;

/** 把所有 operation 的 `x-branch-id` 標頭改為選填。 */
export type BranchlessPaths = {
  [Path in keyof paths]: {
    [Method in keyof paths[Path]]: Method extends 'parameters'
      ? paths[Path][Method]
      : StripBranchFromOperation<paths[Path][Method]>;
  };
};

// ---- Middleware ----

/** 帶入目前分校與（開發模式下的）登入身分。呼叫端明確指定的 x-branch-id 優先。 */
const contextHeaders: Middleware = {
  onRequest({ request }) {
    const { branchId, devUserId } = requestContext.get();
    if (branchId && !request.headers.has(BRANCH_HEADER)) {
      request.headers.set(BRANCH_HEADER, branchId);
    }
    if (devUserId && !request.headers.has(DEV_USER_HEADER)) {
      request.headers.set(DEV_USER_HEADER, devUserId);
    }
    return request;
  },
  onResponse({ response }) {
    if (response.status === 401) requestContext.notifyUnauthenticated();
    return response;
  },
};

/**
 * 型別安全的 API client。型別由 apps/api/openapi.json 產生（pnpm --filter @erp/web api-types），
 * 不要手寫 API 的請求或回應型別。
 *
 * - 分校層級 API 的 `x-branch-id` 會自動帶入目前選定的分校（見 BranchProvider）。
 * - 回應用 `unwrap()`（api/errors.ts）取出資料，錯誤會轉成 `ApiError`。
 */
export const api = createClient<BranchlessPaths>({ baseUrl, credentials: 'include' });
api.use(contextHeaders);
