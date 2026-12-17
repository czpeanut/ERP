import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: path.join(__dirname, '../../'),
  transpilePackages: ['@erp/shared'],
  // 不要在 next dev 時自動產生 AGENTS.md（協作規範在根目錄 CLAUDE.md）
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
