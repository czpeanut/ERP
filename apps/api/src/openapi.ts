/**
 * 產生 OpenAPI 契約檔 apps/api/openapi.json（提交進 repo）。
 * 前端依此檔產生型別；CI 會檢查此檔與程式碼一致，改了 API 卻沒重新產生會失敗。
 */
import 'reflect-metadata';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { buildOpenApi, createApp } from './app.factory';

process.env.DATABASE_URL ??= 'postgresql://placeholder/placeholder'; // 產生契約不需要連線

async function main() {
  const app = await createApp(['error']);
  const doc = buildOpenApi(app);
  const out = path.resolve(__dirname, '../openapi.json');
  writeFileSync(out, `${JSON.stringify(doc, null, 2)}\n`);
  await app.close();
  console.log(`已寫入 ${out}`);
}

void main();
