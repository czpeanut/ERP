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
需要測試資料時，在主機上執行 `pnpm db:seed`（`DATABASE_URL` 指向 compose 的資料庫）。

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

- 雲端平台（GCP／AWS／其他）與帳號
- 正式環境網域
