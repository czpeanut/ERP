import { API_URL, WEB_URL } from './env';

const TIMEOUT_MS = Number(process.env.E2E_WAIT_TIMEOUT_MS ?? 180_000);

/** 等待 api 與 web 都能回應，避免 docker compose 剛啟動時測試就開始跑。 */
async function waitFor(url: string, deadline: number) {
  let last = '';
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
      last = `HTTP ${res.status}`;
    } catch (e) {
      last = (e as Error).message;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`等待 ${url} 逾時（最後結果：${last}）。請先執行 docker compose up -d --build`);
}

export default async function globalSetup() {
  const deadline = Date.now() + TIMEOUT_MS;
  await waitFor(`${API_URL}/health`, deadline);
  await waitFor(WEB_URL, deadline);
}
