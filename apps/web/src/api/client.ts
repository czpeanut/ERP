import createClient from 'openapi-fetch';
import type { paths } from './schema';

/**
 * API 位址：
 * - 瀏覽器端用 NEXT_PUBLIC_API_URL（建置時寫入）。
 * - 伺服器端元件優先用 API_INTERNAL_URL（執行時讀取，例如容器內的 http://api:3001）。
 */
const baseUrl =
  (typeof window === 'undefined' ? process.env.API_INTERNAL_URL : undefined) ??
  process.env.NEXT_PUBLIC_API_URL ??
  'http://localhost:3001';

/**
 * 型別安全的 API client。型別由 apps/api/openapi.json 產生（pnpm --filter @erp/web api-types），
 * 不要手寫 API 的請求或回應型別。
 */
export const api = createClient<paths>({ baseUrl, credentials: 'include' });
