# 部署

> 狀態：映像檔與本機 Docker Compose 已完成；雲端平台尚未選定，下方為建議做法，選定後由 A0 補上自動部署流程。

## 映像檔

| 映像      | 建置指令（於 repo 根目錄）                                                                                 | 用途                                   |
| --------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| API       | `docker build -f apps/api/Dockerfile --target runtime -t erp-api .`                                        | 後端服務，port 3001                    |
| Migration | `docker build -f apps/api/Dockerfile --target migrate -t erp-migrate .`                                    | 部署前執行一次 `prisma migrate deploy` |
| 前端      | `docker build -f apps/web/Dockerfile --build-arg NEXT_PUBLIC_API_URL=https://api.example.com -t erp-web .` | Next.js，port 3000                     |

前端的 `NEXT_PUBLIC_API_URL` 在**建置時**寫入（瀏覽器用）；伺服器端元件在執行時讀 `API_INTERNAL_URL`。

## 環境變數

| 變數                  | 服務           | 說明                                                                                                              |
| --------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`        | API、Migration | PostgreSQL 連線字串                                                                                               |
| `API_PORT` 或 `PORT`  | API            | 預設 3001                                                                                                         |
| `WEB_ORIGIN`          | API            | 允許的前端網址（CORS），多個以逗號分隔；**正式環境必填**，未設定時 API 無法啟動                                   |
| `PDF_FONT_PATH`       | API            | 選填。收據 PDF 的中文字型檔路徑；預設使用映像內附的 `apps/api/assets/fonts/NotoSansTC-Regular.ttf`（SIL OFL 1.1） |
| `NODE_ENV`            | API            | 正式環境設 `production`：關閉 `/docs` 與開發用登入                                                                |
| `DEV_AUTH`            | API            | **正式環境不可設定**                                                                                              |
| `NEXT_PUBLIC_API_URL` | 前端（建置時） | 瀏覽器呼叫 API 的網址                                                                                             |
| `API_INTERNAL_URL`    | 前端（執行時） | 伺服器端呼叫 API 的網址                                                                                           |

## 網域與登入 Cookie

登入後 API 設定 `erp_session` cookie（httpOnly、Secure、`SameSite=Lax`）。`SameSite=Lax` 的 cookie 只會在**同一個網站**（same-site，同一個可註冊網域）的請求中送出，所以：

- 前端與 API 要放在同一個網域底下，例如前端 `https://erp.example.com.tw`、API `https://api.erp.example.com.tw`。
- **不可以**直接用雲端平台給的預設網址（例如兩個不同的 `*.run.app`、`*.vercel.app`）：這些網域在 Public Suffix List 上，彼此是不同網站，瀏覽器不會送出登入 cookie，登入後會一直被當成未登入。
- `WEB_ORIGIN` 設為前端的完整網址（含 `https://`），`NEXT_PUBLIC_API_URL` 設為 API 的網址。
- 本機的 `localhost:3000` 與 `localhost:3001` 是同一個網站，不受影響。

## 本機試用

```bash
docker compose up --build
```

前端 http://localhost:3000、API http://localhost:3001、API 文件 http://localhost:3001/docs。
compose 會依序執行 migration（`migrate`）與示範資料（`seed`，可重複執行），再啟動 API 與前端。
打開 http://localhost:3000/login，在「試用：選一個示範帳號直接登入」點一個帳號即可（`DEV_AUTH` 試用模式，**正式環境務必關閉**）。

| 示範帳號                 | 身分                       | 可以測什麼                                                           |
| ------------------------ | -------------------------- | -------------------------------------------------------------------- |
| hq@example.com           | 總部管理者                 | 組織（品牌／區域／分校）、廠商、指派任務、建立數據回報表單、書務統計 |
| region.north@example.com | 區域主任（台北、板橋）     | 指派任務給所轄分校、看回報總覽與月報統計                             |
| manager.tpe@example.com  | 台北總校主任               | 叫書、庫存與發書、我的任務、填數據回報、帳務與排課                   |
| staff.ntp@example.com    | 板橋分校行政               | 分校日常作業                                                         |
| leader.math@example.com  | 團隊負責人（北部國中數學） | 團隊書單、課表校稿、團隊任務、講師月報                               |
| teacher.wang@example.com | 老師（台北、板橋）         | 我的課表、講師叫書、填講師月報、我的任務                             |
| vendor@example.com       | 廠商（大地印刷）           | 廠商入口：確認訂單、填預計交期、出貨                                 |

通知（右上角鈴鐺）會即時出現；Email 只在設定 `SMTP_URL`、`MAIL_FROM` 時寄出，否則只寫入 `email_outbox`。
不用 docker 時，也可以在主機上 `pnpm db:deploy && pnpm db:seed`，再分別啟動 API（`DEV_AUTH=true`）與前端（`NEXT_PUBLIC_DEV_AUTH=true` 或 `pnpm --filter @erp/web dev`）。

## Render 試用版（展示用，不要放真實資料）

根目錄的 `render.yaml` 是 Render Blueprint，會建立兩樣東西：

- 一個免費的 PostgreSQL（`erp-db`）。
- 一個網頁服務（`erp-demo`）。

`erp-demo` 用 `deploy/render/Dockerfile` 建置，把 API 和前端放在同一個容器：

- 對外只有前端一個網址；瀏覽器呼叫 `/backend/*`，由 Next 轉送給容器內的 API（127.0.0.1:3001）。所以不用設定 CORS，也不用處理跨網域 cookie。
- 每次啟動，`deploy/render/start.sh` 會依序執行 migration、示範資料（可以重複執行，不會重複建檔），再啟動 API 和前端。
- 登入頁保留「示範帳號一鍵登入」（`DEV_AUTH`）。拿到網址的人都能用任何示範帳號登入。

**第一次部署**

1. 到 https://render.com 用 GitHub 帳號註冊並登入，授權 Render 讀取 `czpeanut/ERP`。
2. 在 Dashboard 依序點 **New** → **Blueprint**，選 `czpeanut/ERP`，分支選 `main`。
3. Render 會讀到 `render.yaml` 並列出 `erp-db` 和 `erp-demo`，按 **Apply**（或 Deploy Blueprint）。
4. 等 `erp-demo` 建置完成，大約 10 到 15 分鐘。完成後打開服務頁面上方的網址（`https://erp-demo-xxxx.onrender.com`），會自動進入登入頁。

**之後更新**

`main` 有新的合併時，Render 會自動重新建置並部署。

**免費方案的限制（以 Render 官網為準）**

- 閒置約 15 分鐘後服務會休眠，下次打開要等約 1 分鐘喚醒。
- 免費資料庫大約 30 天後到期。到期前要升級成付費方案（約每月 7 美元起），或刪除後重建（資料會重來）。
- 記憶體上限 512MB；本機量測 API 加前端合計約 275MB。

**改成正式環境前**，要拿掉一鍵登入（`DEV_AUTH`、`NEXT_PUBLIC_DEV_AUTH`）和每次啟動都執行的示範資料，並依下一節處理網域、備份與機密。

## 雲端部署建議（自家使用、單一租戶）

選定平台前的建議，以 GCP 為例（AWS、Zeabur 等做法相同）：

1. **資料庫**：Cloud SQL for PostgreSQL 16，開啟每日自動備份與時間點還原（PITR），備份保留至少 30 天。
2. **API 與前端**：Cloud Run 各一個服務，綁定同一個自訂網域底下的子網域（見「網域與登入 Cookie」）；API 只允許前端網域的 CORS。
3. **Migration**：部署流程中先以 `erp-migrate` 映像跑一次 Cloud Run Job，成功後才更新 API。
4. **機密**：`DATABASE_URL` 放在 Secret Manager，不寫在設定檔。
5. **CI/CD**：`main` 分支合併後 → 建置三個映像 → 推到 Artifact Registry → 執行 migration → 部署測試環境；正式環境手動核准後部署。

## 備份與還原

- 自動備份由代管資料庫負責；另每週匯出一次 `pg_dump` 到另一個儲存位置（不同區域）。
- Phase 4 上線前要做一次還原演練：從備份還原到新資料庫、啟動 API、核對帳務數字。

## 待決定

- 正式環境的雲端平台（GCP／AWS／其他）與帳號；試用版已改用 Render（見上方）
- 正式環境網域
