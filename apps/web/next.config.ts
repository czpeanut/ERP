import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: path.join(__dirname, '../../'),
  transpilePackages: ['@erp/shared'],
  // 不要在 next dev 時自動產生 AGENTS.md（協作規範在根目錄 CLAUDE.md）
  agentRules: false,
  experimental: { agentUpgrade: false },
  // 單一網址部署（例如 Render 試用版）：瀏覽器打 /backend/*，由 Next 轉送給同一台機器上的 API。
  // API_PROXY_TARGET 在建置時讀取；沒設定就不轉送（本機與 docker compose 照舊直連 API）。
  async rewrites() {
    const target = process.env.API_PROXY_TARGET;
    return target ? [{ source: '/backend/:path*', destination: `${target}/:path*` }] : [];
  },
};

export default nextConfig;
