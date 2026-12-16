import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { defineConfig } from 'vitest/config';

loadEnv({ path: path.resolve(__dirname, '../../.env'), quiet: true });

export default defineConfig({
  test: { fileParallelism: false },
});
