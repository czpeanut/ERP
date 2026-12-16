import { expect, test } from '../src/fixtures';

test('首頁顯示 API 與資料庫狀態正常', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '補習班 ERP' })).toBeVisible();
  await expect(page.getByTestId('api-status')).toHaveText('正常');
});
