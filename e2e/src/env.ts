import path from 'node:path';
import { config as loadEnv } from 'dotenv';

// 本機執行時讀 repo 根目錄的 .env；CI 直接用環境變數。
loadEnv({ path: path.resolve(__dirname, '../../.env'), quiet: true });

/** 前端網址（docker compose 的 web 服務）。 */
export const WEB_URL = process.env.E2E_WEB_URL ?? 'http://localhost:3000';
/** API 網址（docker compose 的 api 服務）。 */
export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:3001';
/** 測試資料工廠直接寫入的資料庫（與 api 服務連同一個資料庫）。 */
export const DATABASE_URL =
  process.env.E2E_DATABASE_URL ??
  process.env.DATABASE_URL ??
  'postgresql://erp:erp@localhost:5432/erp';
