#!/usr/bin/env bash
# Render 試用版的啟動流程：migration → 示範資料（可重複執行）→ API（內部 3001）＋前端（對外 $PORT）。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT/packages/db"
pnpm exec prisma migrate deploy
pnpm exec tsx prisma/seed.ts

cd "$ROOT/apps/api"
# 試用模式：DEV_AUTH 只在 NODE_ENV 不是 production 時有效
NODE_ENV=development DEV_AUTH=true API_PORT=3001 node dist/main.js &

cd "$ROOT"
API_INTERNAL_URL=http://127.0.0.1:3001 HOSTNAME=0.0.0.0 PORT="${PORT:-10000}" \
  node apps/web/.next/standalone/apps/web/server.js &

# 任一個程序結束就讓容器結束，Render 會自動重啟
wait -n
