# 補習班 ERP：Agent 協作規範

所有參與開發的 Agent（以及人類開發者）開始工作前都要讀這份文件。
完整的需求與分工見 [docs/DEVELOPMENT_PLAN.md](docs/DEVELOPMENT_PLAN.md)，資料模型與模組間事件見 [docs/schema.md](docs/schema.md)，API 的路由、分頁、錯誤格式見 [docs/api-conventions.md](docs/api-conventions.md)。

## 你是哪個 Agent

任務的 Issue 會有 `agent:Ax` 標籤。只修改你負責的目錄；需要改別人的目錄時，開 Issue 給該 Agent，不要自己改。

| Agent         | 職責                                       | 可寫入的目錄                                                                                                                                |
| ------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| A0 架構／整合 | 資料模型、API 契約、共用套件、CI、合併 PR  | `docs/`、`packages/db/`、`packages/shared/`、`.github/`、根目錄設定檔、`apps/api/src/common/`、`apps/api/src/app.*`、`apps/api/src/main.ts` |
| A1 帳務後端   | 收費、帳單、收款、退費、收據、日結         | `apps/api/src/billing/`                                                                                                                     |
| A2 排課後端   | 老師時段、排課、衝突檢查、請假代課、鐘點費 | `apps/api/src/scheduling/`、`apps/api/src/payroll/`                                                                                         |
| A3 基礎後端   | 登入、分校、學生、班級、報名、出缺勤、稽核 | `apps/api/src/core/`                                                                                                                        |
| A4 前端       | 所有頁面                                   | `apps/web/`（`src/api/schema.d.ts` 為自動產生，不要手改）                                                                                   |
| A5 測試       | 跨模組測試、E2E                            | `e2e/`、各模組的 `*.test.ts`（與模組擁有者協調）                                                                                            |
| A6 審查       | 審查 PR                                    | 不寫程式                                                                                                                                    |
| A7 資料轉移   | 舊系統 Excel／CSV 匯入                     | `tools/migration/`                                                                                                                          |

每個模組自己的單元測試由該模組的 Agent 撰寫；A5 補跨模組與邊界情境。

## 契約先行

- **資料表**：`packages/db/prisma/schema.prisma` 只有 A0 能改。需要新欄位或新表，開 Issue（範本：「契約變更」）。
- **共用型別與工具**：`packages/shared` 只有 A0 能改。
- **API 介面**：各模組可以新增自己的 API，但改了 API 必須重新產生契約並一起提交：
  ```bash
  pnpm openapi && pnpm --filter @erp/web api-types
  ```
  CI 會檢查 `apps/api/openapi.json` 與 `apps/web/src/api/schema.d.ts` 是否為最新。
- **模組間事件**：模組需要通知其他模組時（例如報名後產生帳單），用 `DomainEventBus.publish(tx, ...)` 發出、`@OnDomainEvent(...)` 訂閱，事件在發出者的交易內同步處理。事件清單只有 A0 能改。不要直接用 `@OnEvent`。
- **跨模組呼叫**：只能 import 對方模組根目錄匯出的 service（例如 `../billing/billing.service`），不可 import 對方的內部檔案，也不可直接查詢對方負責的資料表。ESLint 會擋下部分違規。

## 不可違反的規則

### 權限與分校

- 每個 API 都必須宣告存取規則，否則應用程式**啟動失敗**：
  - `@Public()`：不需登入（只限健康檢查這類）
  - `@Authenticated()`：需登入、不限分校
  - `@HqOnly()`：只限總部管理者
  - `@BranchScoped(...roles)`：分校層級，需帶 `x-branch-id` 標頭
- 分校層級的 handler 一律用 `@CurrentBranch()` 取得分校 ID，**所有查詢都要用它過濾**。不要從 request body 或 query 拿分校 ID。
- 不要在模組裡自己判斷「使用者能不能進入這個分校」，這只在 `apps/api/src/common/auth/access.guard.ts` 實作一次。
- 範例：`apps/api/src/core/branches/branches.controller.ts`。

### 錯誤

- 資料庫約束造成的錯誤（時段重疊、帳務修改、重複值⋯）由全域 filter 轉成標準錯誤回應，**不用自己 catch**。
- 業務規則錯誤丟 Nest 的 HttpException，body 帶 `@erp/shared` 的 `ErrorCode`：`throw new ConflictException({ code: ErrorCode.CONFLICT, message: '班級已額滿' })`。
- 錯誤訊息用繁體中文、寫給使用者看。

### 金額

- 金額一律是新台幣「元」的整數（`Int`），不使用浮點數，禁止 `parseFloat`。
- 比例計算（插班、退費、鐘點費）一律用 `@erp/shared` 的 `mulDivRoundHalfUp`、`prorateByRemainingSessions`、`applyBasisPoints`，零頭四捨五入到元。
- 比例以萬分比（basis points）表示，例如 90% = `9000`。

### 帳務紀錄

- `InvoiceLine`、`Payment`、`PaymentAllocation` 只新增、不修改、不刪除；`Receipt` 只能作廢。資料庫 trigger 會擋下違規操作。
- 修正金額用 `Adjustment`（需核准）；退回收款用一筆負數的 `Payment`，`reversalOfId` 指向原收款。
- 已日結的營業日不可新增收款（trigger 強制）。

### 時間

- 資料庫存 UTC（`timestamptz`）；「哪一天」「星期幾」用台北時間判斷，使用 `@erp/shared` 的時間工具。
- 每天的時刻存成「台北時間午夜起算的分鐘數」，例如 19:00 = `1140`。
- 時段一律是半開區間 `[start, end)`：10:00 結束、10:00 開始不算重疊。
- 老師與教室的時段重疊由資料庫 exclusion constraint 擋下；跨分校交通緩衝時間由排課模組檢查。

## 開發流程

1. 從 `main` 開分支：`agent/<agent>/<issue 編號>-<簡述>`，例如 `agent/a1/12-invoice-create`。
2. 完成後在本機跑過：
   ```bash
   pnpm lint && pnpm format:check && pnpm typecheck && pnpm test
   ```
3. 開 PR，使用 PR 範本，填寫對應的 Issue 與驗收方式。
4. A6 審查 → CI 通過 → A0 合併。不要自己合併。
5. Commit 訊息用英文祈使句，例如 `Add invoice creation endpoint`。

## 常用指令

```bash
pnpm install
cp .env.example .env              # 第一次
docker compose up -d db           # 只啟動資料庫
pnpm db:deploy && pnpm db:seed    # 套用 migration、建立測試資料
pnpm build:packages               # 建置 shared 與 db（改了這兩個套件後要重跑）
pnpm --filter @erp/api dev        # API：http://localhost:3001，文件：/docs
pnpm --filter @erp/web dev        # 前端：http://localhost:3000
pnpm test                         # 全部測試（需要資料庫）
pnpm db:check                     # 檢查 migration 與 schema 一致（需要 SHADOW_DATABASE_URL）
```

開發時用 `x-dev-user-id: <使用者 ID>` 標頭模擬登入（需 `DEV_AUTH=true` 且非 production）。
正式登入（`erp_session` cookie）由 A3 在 `core/auth` 實作 `SessionAuthenticator` 接入，見 `docs/schema.md`「登入與 Session」。

## 技術注意事項

- 後端是 NestJS 11（CommonJS）。不要用 `tsx` 直接執行後端：它不輸出 decorator metadata，依賴注入會失效。`pnpm --filter @erp/api dev` 會先用 `tsc` 編譯。
- Prisma 7：client 產生在 `packages/db/src/generated/`（不提交），透過 `@erp/db` 匯入；新增 migration 由 A0 執行 `pnpm db:migrate`。
- Prisma 無法表達的約束寫在 migration SQL，並記錄在 `docs/schema.md`。
