import { ErrorCode } from '@erp/shared';
import { api } from '@/api/client';
import { ApiError, toApiError, unwrap } from '@/api/errors';
import { requestContext } from '@/api/request-context';
import { readStorage, STORAGE_KEYS, writeStorage } from '@/lib/storage';
import type { CurrentUser } from './types';

/**
 * 登入方式：
 * - 正式：`POST /auth/login`（email＋密碼），後端設定 httpOnly 的 `erp_session` cookie，
 *   之後的請求由瀏覽器自動帶上（api client 設定了 credentials: 'include'）。
 * - 開發：以 `x-dev-user-id` 標頭模擬登入。使用者 ID 存在 localStorage（`erp.devUserId`），
 *   E2E 測試可直接寫入。後端只在 DEV_AUTH=true 且非 production 時接受這個標頭，
 *   其他情況下會被忽略（等同未登入），所以前端一律帶上不會有安全問題。
 *
 * 兩種方式都以 `GET /auth/me` 取得使用者與角色。
 */

/** 登入頁是否顯示「以使用者 ID 登入」：next dev，或建置時設定 NEXT_PUBLIC_DEV_AUTH=true。 */
export const SHOW_DEV_LOGIN =
  process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_DEV_AUTH === 'true';

async function fetchMe(): Promise<CurrentUser | null> {
  const result = await api.GET('/auth/me').catch((e: unknown) => {
    throw toApiError(e);
  });
  if (result.response.status === 401) return null;
  return unwrap(result);
}

/** 頁面載入時還原登入狀態；未登入回傳 null。 */
export async function restoreSession(): Promise<CurrentUser | null> {
  const devUserId = readStorage(STORAGE_KEYS.devUserId);
  requestContext.setDevUserId(devUserId);
  const user = await fetchMe();
  if (!user && devUserId) {
    requestContext.setDevUserId(null);
    writeStorage(STORAGE_KEYS.devUserId, null);
  }
  return user;
}

export async function loginWithPassword(email: string, password: string): Promise<CurrentUser> {
  requestContext.setDevUserId(null);
  writeStorage(STORAGE_KEYS.devUserId, null);
  return unwrap(
    await api
      .POST('/auth/login', { body: { email: email.trim(), password } })
      .catch((e: unknown) => {
        throw toApiError(e);
      }),
  );
}

export async function loginAsDevUser(userId: string): Promise<CurrentUser> {
  const id = userId.trim();
  requestContext.setDevUserId(id);
  const user = await fetchMe();
  if (!user) {
    requestContext.setDevUserId(null);
    throw new ApiError({
      statusCode: 401,
      code: ErrorCode.UNAUTHENTICATED,
      message: '找不到這個使用者，或帳號已停用',
    });
  }
  writeStorage(STORAGE_KEYS.devUserId, id);
  return user;
}

export async function logout(): Promise<void> {
  requestContext.setDevUserId(null);
  writeStorage(STORAGE_KEYS.devUserId, null);
  // 撤銷 Session 失敗（例如已過期）也視為已登出
  await api.POST('/auth/logout').catch(() => undefined);
}
