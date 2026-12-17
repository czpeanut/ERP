/**
 * Playwright fixtures：所有測試都從這裡 import `test` 與 `expect`。
 *
 * - `factory`：測試資料工廠（見 factory.ts）。
 * - `apiAs(userId, branchId?)`：以開發用標頭模擬登入的 API client（需 api 以 DEV_AUTH=true 啟動）。
 *   正式登入完成後，UI 測試改用登入流程；API 測試可繼續使用這個 helper。
 */
import { test as base, expect, type APIRequestContext } from '@playwright/test';
import { createPrismaClient, type PrismaClient } from '@erp/db';
import { BRANCH_HEADER } from '@erp/shared';
import { API_URL, DATABASE_URL } from './env';
import { Factory } from './factory';

/** 開發用登入標頭，對應 apps/api/src/common/auth/authentication.service.ts。 */
export const DEV_USER_HEADER = 'x-dev-user-id';

export type ApiAs = (userId?: string, branchId?: string) => Promise<APIRequestContext>;

export const test = base.extend<{ factory: Factory; apiAs: ApiAs }, { prisma: PrismaClient }>({
  // 每個 worker 共用一個資料庫連線
  prisma: [
    // eslint-disable-next-line no-empty-pattern -- Playwright 規定 fixture 第一個參數須為解構
    async ({}, use) => {
      const prisma = createPrismaClient(DATABASE_URL);
      await use(prisma);
      await prisma.$disconnect();
    },
    { scope: 'worker' },
  ],

  factory: async ({ prisma }, use) => {
    await use(new Factory(prisma));
  },

  apiAs: async ({ playwright }, use) => {
    const contexts: APIRequestContext[] = [];
    await use(async (userId, branchId) => {
      const ctx = await playwright.request.newContext({
        baseURL: API_URL,
        extraHTTPHeaders: {
          ...(userId ? { [DEV_USER_HEADER]: userId } : {}),
          ...(branchId ? { [BRANCH_HEADER]: branchId } : {}),
        },
      });
      contexts.push(ctx);
      return ctx;
    });
    await Promise.all(contexts.map((c) => c.dispose()));
  },
});

export { expect };
