import { defineConfig, devices } from '@playwright/test';
import { WEB_URL } from './src/env';

const CI = !!process.env.CI;

/**
 * E2E 測試：對已啟動的整個系統（docker compose 的 db、api、web）執行。
 * 啟動方式見 e2e/README.md。
 */
export default defineConfig({
  testDir: './tests',
  globalSetup: './src/global-setup.ts',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  workers: CI ? 4 : undefined,
  reporter: CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: WEB_URL,
    locale: 'zh-TW',
    timezoneId: 'Asia/Taipei',
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
