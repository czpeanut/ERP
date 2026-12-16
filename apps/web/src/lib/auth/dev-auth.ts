import { ErrorCode } from '@erp/shared';
import { api } from '@/api/client';
import { ApiError, toApiError } from '@/api/errors';
import { requestContext } from '@/api/request-context';
import { readStorage, STORAGE_KEYS, writeStorage } from '@/lib/storage';
import type { AuthAdapter, CurrentUser } from './types';

export interface DevLoginInput {
  userId: string;
}

/**
 * 開發用登入：以 `x-dev-user-id` 標頭模擬登入（後端需 DEV_AUTH=true 且非 production）。
 * 使用者 ID 存在 localStorage（`erp.devUserId`），E2E 測試可直接寫入這個值略過登入頁。
 *
 * 目前後端沒有「取得目前使用者」的 API，以 `GET /me/branches` 是否成功判斷身分有效；
 * 名稱與角色無法取得（roles = null）。
 */
async function verify(userId: string): Promise<CurrentUser | null> {
  requestContext.setDevUserId(userId);
  const { error, response } = await api.GET('/me/branches').catch((e: unknown) => {
    throw toApiError(e);
  });
  if (response.status === 401) {
    requestContext.setDevUserId(null);
    return null;
  }
  if (error !== undefined) throw toApiError(error, response.status);
  return { id: userId, name: null, roles: null };
}

export const devAuth: AuthAdapter<DevLoginInput> = {
  mode: 'dev',

  async restore() {
    const userId = readStorage(STORAGE_KEYS.devUserId);
    if (!userId) return null;
    const user = await verify(userId);
    if (!user) writeStorage(STORAGE_KEYS.devUserId, null);
    return user;
  },

  async login({ userId }) {
    const id = userId.trim();
    const user = await verify(id);
    if (!user) {
      throw new ApiError({
        statusCode: 401,
        code: ErrorCode.UNAUTHENTICATED,
        message: '找不到這個使用者，或帳號已停用',
      });
    }
    writeStorage(STORAGE_KEYS.devUserId, id);
    return user;
  },

  async logout() {
    requestContext.setDevUserId(null);
    writeStorage(STORAGE_KEYS.devUserId, null);
  },
};
