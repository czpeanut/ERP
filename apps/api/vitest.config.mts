import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

loadEnv({ path: path.resolve(import.meta.dirname, '../../.env'), quiet: true });

export default defineConfig({
  // NestJS 依賴 decorator metadata，esbuild 不支援，改用 SWC 轉譯。
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: { fileParallelism: false },
});
