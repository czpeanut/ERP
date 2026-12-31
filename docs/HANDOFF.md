# 交接文件

給接手的 Agent（例如 Antigravity）與人類開發者。寫於 2026-12-18，對應 `main` 的 PR #80 合併後的狀態。

**開工前依序讀這些文件：**

1. 本文件。
2. [CLAUDE.md](../CLAUDE.md)：協作規範與不可違反的規則。這些規則對任何 Agent 都適用，不只 Claude。
3. [docs/schema.md](schema.md)：資料模型、資料庫約束、模組間事件。
4. [docs/api-conventions.md](api-conventions.md)：API 路由、分頁、錯誤格式。
5. [docs/DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md)：各階段待辦。
6. [docs/client-requirements.md](client-requirements.md)：客戶需求整理與待確認事項。

---

## 1. 專案是什麼

這是給「多品牌補習班總部」用的 ERP。核心是學費帳務與老師時段（排課），另外有客戶提出的教務營運需求：組織、排課校稿、任務與數據回報、書務與廠商。

- **組織架構：** 品牌 → 區域 → 縣市區 → 分校。一間分校屬於一個品牌。
- **團隊：** 例如「北部國中數學」。老師原則上只屬於一個團隊，但允許例外兼任。
- **角色：**
  - 總部（`HQ_ADMIN`）
  - 區主任（`REGION_MANAGER`）
  - 分校主任（`BRANCH_MANAGER`）
  - 行政（`STAFF`）
  - 老師（`TEACHER`）
  - 團隊負責人（`TEAM_LEADER`）
  - 廠商（以 `users.vendorId` 判斷，沒有獨立角色）

## 2. 技術架構

| 位置                 | 內容                                                                                               |
| -------------------- | -------------------------------------------------------------------------------------------------- |
| `apps/api`           | NestJS 11（CommonJS，用 `tsc` 編譯，**不要用 tsx 執行**）；測試用 vitest + supertest，連真的資料庫 |
| `apps/web`           | Next.js 16、React 19、Tailwind 4、shadcn/ui、react-query、openapi-fetch                            |
| `packages/db`        | Prisma 7（adapter-pg）、migration、seed                                                            |
| `packages/shared`    | 共用列舉、錯誤碼、金額與時間工具                                                                   |
| `docker-compose.yml` | db → migrate → seed → api → web                                                                    |

- **環境需求：** pnpm 10.28、Node 22 以上、PostgreSQL 16。
- **API 型別：** 前端的 API 型別由 `apps/api/openapi.json` 自動產生到 `apps/web/src/api/schema.d.ts`，不要手改。

## 3. 目前完成的功能

| 區塊                                                       | 後端                                                          | 前端頁面                                                                                                                          |
| ---------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 基礎（分校、使用者、學生、家長、課程、班級、教室、報名）   | `core/`                                                       | `(app)/branches`、`users`、`students`、`guardians`、`courses`、`classes`、`classrooms`                                            |
| 學費帳務：收費方案、帳單、收款、收據字軌                   | `billing/`                                                    | `(app)/invoices`、`payments`                                                                                                      |
| 排課：老師、可授課時段、排課、衝突檢查、假日               | `scheduling/`                                                 | `(app)/teachers`、`availability`、`timetable`                                                                                     |
| A. 組織與角色（品牌、區域、縣市區、團隊）                  | `core/organization`、權限裝飾器                               | `(app)/organization`                                                                                                              |
| B. 排課校稿（排課意願 → 校稿 → 定稿、升級、課表 PDF）      | `scheduling/plans`                                            | `(app)/schedule-plans`、`my-plan-schedules`、`team/plan-reviews`                                                                  |
| C. 任務、數據回報、講師月報                                | `ops/`                                                        | `(app)/my-tasks`、`tasks`、`report-forms`、`reports`、`my-monthly-reports`、`monthly-stats`、`team/tasks`、`team/monthly-reports` |
| D. 書務：廠商、書單、叫書、廠商入口、分校書庫、統計、Excel | `books/`                                                      | `(app)/book-orders`、`book-inventory`、`vendors`、`book-stats`、`team/books`、`vendor/`                                           |
| 通知：站內鈴鐺、Email 佇列、排程提醒                       | `common/notifications`                                        | 右上角鈴鐺                                                                                                                        |
| 試用：示範帳號一鍵登入                                     | `common/auth/dev-login.controller.ts`（`DEV_AUTH=true` 才有） | `/login`                                                                                                                          |

**最近一次全部檢查的結果**

- lint、format、typecheck 全部通過。
- 測試：shared 10、db 29、web 45、api 414，全數通過。
- `pnpm db:check` 結果為 No difference detected。

## 4. 待辦（建議順序）

### 4.1 立即：協助使用者在 Windows 本機跑起來（進行中）

- 使用者用 **Windows cmd、不使用 Docker**，需要的軟體用 winget 安裝（Git、Node LTS、PostgreSQL 16）。
- 使用者上次卡在兩個地方：
  1. 在 `C:\Windows\System32` 執行 `pnpm install`。這是位置錯誤，要先切到專案資料夾：`cd /d %USERPROFILE%\erp`。
  2. 登入頁顯示「系統狀態：無法連線」。這代表 API 沒啟動，通常是 `.env` 或初始化沒做完。
- 完整的 cmd 步驟：

  ```bat
  cd /d %USERPROFILE%\erp
  copy .env.example .env
  pnpm install
  pnpm build:packages
  pnpm db:deploy
  pnpm db:seed
  start "ERP API" cmd /k pnpm --filter @erp/api dev
  start "ERP WEB" cmd /k pnpm --filter @erp/web dev
  ```

- 資料庫需事先建立帳號 `erp`（密碼 `erp`，要有 CREATEDB 權限）與資料庫 `erp`。
- **這套 Windows 流程還沒有在 Windows 上實際驗證過。** 建議在 README 或 `docs/deployment.md` 補一節「Windows 不用 Docker」，或寫一個 `scripts/setup-windows.cmd`。

### 4.2 Phase 2：進階帳務與排課

資料表多已建好，但 API 和頁面還沒做：

- **帳務（`billing/`）：**
  - 折扣規則（`DiscountRule`）
  - 插班比例計費、轉班差額、部分付款
  - 退費（`RefundRule`、`Refund`）
  - 調整單（`Adjustment`，需要核准）
  - 日結關帳（`DailyClose`，trigger 已經會擋已日結日的收款）
  - 欠費清單、營收報表
- **排課與鐘點費（`scheduling/`、`payroll/`）：**
  - 請假（`LeaveRequest`）、代課（`Substitution`）、補課
  - 老師費率（`TeacherRate`）
  - 鐘點費月結（`PayrollPeriod`、`PayrollLine`）
  - `payroll/` 目前只有空的 module。
- **出缺勤（`core/`）：** 點名（`Attendance`）。
- **資料轉移（`tools/migration/`，目前不存在）：**
  - Excel／CSV 匯入，要能重複執行而不重複建檔。
  - 已有 `ImportBatch`、`LegacyIdMap` 兩張表可用。
  - 需要客戶先提供舊系統的匯出樣本（Issue #27）。

### 4.3 測試

- 前端 E2E（Issue #26）：`e2e/` 目錄是空的。建議用 Playwright 跑兩條流程：
  1. 建學生 → 報名 → 帳單 → 收款 → 收據
  2. 老師時段 → 排課 → 衝突被擋
- Phase 2B 的驗收流程也建議補 E2E。

### 4.4 Phase 0 尾巴

- 試用展示版部署在 Render：設定在 `render.yaml` 與 `deploy/render/`，步驟見 `docs/deployment.md`「Render 試用版」。使用者決定不在本機啟動，4.1 可以略過。

- 選定雲端平台、建立部署管線與資料庫自動備份。見 `docs/deployment.md`「待決定」。
- 上線前一定要關閉 `DEV_AUTH` 和 `NEXT_PUBLIC_DEV_AUTH`。

### 4.5 待客戶確認（不要自己假設）

| 項目                 | 目前做法                                                           |
| -------------------- | ------------------------------------------------------------------ |
| 回報綁定 Google 日曆 | **未實作**，要先問清楚是建提醒還是讀日曆                           |
| 通知管道             | 只有站內通知與 Email；LINE、簡訊需要客戶申請帳號並負擔費用         |
| 任務附件             | 只放外部雲端連結，系統不提供上傳空間                               |
| 數據統整的指標       | 回報表單的項目可以由總部自訂；講師月報固定為學生數、試聽數、留班數 |

### 4.6 之後的階段（暫不排入）

檢測與成績、AI 閱卷、家長 LINE／簡訊、題庫、備課、教材生成。見 `client-requirements.md`。

## 5. 工作方式

- **單一 Agent 接手：** 原本是多 Agent 分工（A0 到 A7，見 CLAUDE.md），現在由單一 Agent 接手，可以修改所有目錄。但「契約先行」的規則照舊：
  - 改資料表：修改 `schema.prisma`，然後執行 `cd packages/db && npx prisma migrate dev --create-only --name <名稱>`。Prisma 無法表達的約束另外寫一個 `*_constraints` migration，並記錄在 `docs/schema.md`。最後依序執行 `pnpm db:deploy`、`pnpm db:generate`、`pnpm build:packages`。
  - 改 API：執行 `pnpm openapi && pnpm --filter @erp/web api-types`，產生的檔案要一起提交。
- **新模組：**
  - 在 `app.module.ts` 註冊。
  - 跨模組只能 import 對方根目錄的 service。
  - ESLint 的 `no-restricted-imports` 要加上新模組的內部路徑。
- **權限：** 每個 API 都必須宣告存取規則，否則啟動會失敗：`@Public`、`@Authenticated`、`@HqOnly`、`@BranchScoped`、`@TeamScoped`、`@VendorScoped`。
- **通知：**
  - 呼叫 `NotificationsService.notify(tx, {...})`，它會同時建立站內通知與 Email。
  - 定時工作實作成 job，在 `onModuleInit` 向 `JobsService` 註冊。
  - 測試時與 `JOBS_DISABLED=true` 時不會自動執行。
- **送出前全部跑過：**
  ```bash
  pnpm lint && pnpm format:check && pnpm typecheck && pnpm test && pnpm db:check
  ```
- **Git：**
  - 從 `main` 開分支，commit 訊息用英文祈使句。
  - 開 PR 時使用 PR 範本。
  - 由使用者決定是否合併。

## 6. 示範資料與帳號

執行 `pnpm db:seed` 會建立示範資料，可以重複執行。登入頁會列出示範帳號，點一下即可登入。

| 帳號                     | 身分                       |
| ------------------------ | -------------------------- |
| hq@example.com           | 總部管理者                 |
| region.north@example.com | 區主任（台北、板橋）       |
| manager.tpe@example.com  | 台北總校主任               |
| staff.ntp@example.com    | 板橋分校行政               |
| leader.math@example.com  | 團隊負責人（北部國中數學） |
| teacher.wang@example.com | 老師（台北、板橋）         |
| vendor@example.com       | 廠商（大地印刷）           |

示範帳號沒有密碼，只能透過試用模式登入。正式的密碼登入由 `core/auth` 提供；密碼要由總部在「使用者」頁面設定。

## 7. 已知問題與注意事項

- **本機測試資料庫會累積測試帳號：** e2e 測試會在資料庫留下許多測試帳號，登入頁的示範帳號清單會因此變長（最多列 30 個，依建立時間排序）。乾淨的資料庫只會列出上面 7 個。
- **使用者介面語言：** 使用者以繁體中文溝通，介面文字與錯誤訊息都用繁體中文。
- **Docker Desktop 授權：** 大型企業使用 Docker Desktop 需要付費，使用者因此選擇不用 Docker。部署到 Linux 主機時用 Docker Engine 即可，它是免費的。
