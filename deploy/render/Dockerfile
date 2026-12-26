# Render 試用版：API 與前端放在同一個映像，對外只有前端一個網址（/backend/* 轉送給 API）。
# 由 repo 根目錄建置：docker build -f deploy/render/Dockerfile .
FROM node:22-slim
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @erp/shared build && pnpm --filter @erp/db build && pnpm --filter @erp/api build
# 前端：瀏覽器走同一個網址的 /backend；登入頁顯示示範帳號一鍵登入
ENV NEXT_PUBLIC_API_URL=/backend NEXT_PUBLIC_DEV_AUTH=true API_PROXY_TARGET=http://127.0.0.1:3001
RUN pnpm --filter @erp/web build \
 && cp -r apps/web/.next/static apps/web/.next/standalone/apps/web/.next/static \
 && if [ -d apps/web/public ]; then cp -r apps/web/public apps/web/.next/standalone/apps/web/public; fi
EXPOSE 10000
CMD ["bash", "deploy/render/start.sh"]
