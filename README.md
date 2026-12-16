# 補習班 ERP

多分校補習班的學費帳務與老師時段管理系統。

- 開發大綱：[docs/DEVELOPMENT_PLAN.md](docs/DEVELOPMENT_PLAN.md)
- 資料模型：[docs/schema.md](docs/schema.md)
- 部署：[docs/deployment.md](docs/deployment.md)
- 協作規範（開發前必讀）：[CLAUDE.md](CLAUDE.md)

## 專案結構

```
apps/api          後端（NestJS），API 契約輸出到 apps/api/openapi.json
apps/web          前端（Next.js），型別由 openapi.json 產生
packages/db       Prisma schema、migration、seed
packages/shared   共用列舉、金額與時間工具
tools/migration   舊系統資料轉移
```

## 快速開始

需要 Node.js 22、pnpm 10、PostgreSQL 16（或 Docker）。

```bash
pnpm install
```

```bash
cp .env.example .env
```

```bash
docker compose up -d db
```

```bash
pnpm build:packages && pnpm db:deploy && pnpm db:seed
```

```bash
pnpm --filter @erp/api dev
```

```bash
pnpm --filter @erp/web dev
```

API 文件：http://localhost:3001/docs；前端：http://localhost:3000。

或用 Docker 一次啟動全部：

```bash
docker compose up --build
```
