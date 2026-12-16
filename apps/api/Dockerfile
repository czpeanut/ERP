# 由 repo 根目錄建置：docker build -f apps/api/Dockerfile .
FROM node:22-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @erp/shared build && pnpm --filter @erp/db build && pnpm --filter @erp/api build
RUN pnpm deploy --filter @erp/api --prod --legacy /out

# 執行資料庫 migration 用的映像（部署時先跑這個，再啟動 api）
FROM build AS migrate
WORKDIR /repo/packages/db
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]

FROM node:22-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out .
USER node
EXPOSE 3001
CMD ["node", "dist/main.js"]
