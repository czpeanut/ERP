# E2E 測試

擁有者：A5（測試 Agent）。以 Playwright 對**整個系統**（docker compose 的 db、migrate、api、web）執行。

## 執行

```bash
pnpm install && pnpm build:packages
docker compose up -d --build                    # 啟動全系統（第一次或程式有變更時加 --build）
pnpm --filter @erp/e2e exec playwright install chromium   # 第一次（已預裝 Playwright 的環境不需要）
pnpm --filter @erp/e2e e2e --trace off          # 執行全部測試
pnpm --filter @erp/e2e e2e tests/home.spec.ts   # 只跑一個檔案
pnpm --filter @erp/e2e e2e --trace on           # 除錯失敗的測試時才錄 trace
```

測試開始前會等待 `/health` 與前端首頁可回應（最多 180 秒，`E2E_WAIT_TIMEOUT_MS` 可調整）。

| 環境變數           | 預設                                                               | 用途                     |
| ------------------ | ------------------------------------------------------------------ | ------------------------ |
| `E2E_WEB_URL`      | `http://localhost:3000`                                            | 前端                     |
| `E2E_API_URL`      | `http://localhost:3001`                                            | API                      |
| `E2E_DATABASE_URL` | `DATABASE_URL`，再沒有則 `postgresql://erp:erp@localhost:5432/erp` | 測試資料工廠寫入的資料庫 |

E2E 不屬於 `pnpm test`（需要整個系統啟動），CI 中由獨立的 `e2e` job 執行。

## 撰寫測試

一律從 `src/fixtures.ts` import `test` 與 `expect`：

```ts
import { expect, test } from '../src/fixtures';

test('A 分校行政看不到 B 分校', async ({ factory, apiAs, page }) => {
  const a = await factory.branch();
  const b = await factory.branch();
  const staff = await factory.staff(a.id); // 預設角色 STAFF

  const res = await (await apiAs(staff.id, b.id)).get('/branches/current');
  expect(res.status()).toBe(403);
});
```

| Fixture                     | 說明                                                                              |
| --------------------------- | --------------------------------------------------------------------------------- |
| `factory`                   | 測試資料工廠（`src/factory.ts`），透過 `@erp/db` 直接寫入資料庫                   |
| `prisma`                    | 每個 worker 共用的 PrismaClient，用來查驗資料庫狀態                               |
| `apiAs(userId?, branchId?)` | API client，帶開發用登入標頭 `x-dev-user-id` 與分校標頭 `x-branch-id`（皆可省略） |

工廠提供：`branch`、`user`、`hqAdmin`、`staff`（可指定角色）、`teacher`（含使用者帳號與各分校 TEACHER 角色）、`availability`（老師可授課時段，預設每天全天）、`course`、`classroom`、`class`（含預設收費方案）、`student`（可含家長）。

### 原則

- **每個測試自己建立資料**：工廠產生的代碼都是唯一的，測試可平行執行、不依賴 seed 資料，也不清除資料（CI 每次都是新的資料庫）。
- **不要假設資料表中只有自己的資料**：例如總部看到的分校列表會包含其他測試建立的分校，用 `arrayContaining`／`not.toContain` 斷言。
- 工廠只用來準備「測試前就該存在」的資料；**要驗證的操作本身**（建學生、報名、收款、排課⋯）透過 UI 或 API 進行。
- 前端元素優先用 role、label 定位，需要時請 A4 加上 `data-testid`。
