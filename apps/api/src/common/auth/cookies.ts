import type { ErpRequest } from './access.decorators';

/** Session cookie 名稱（OpenAPI 的 security scheme 也用這個名稱）。 */
export const SESSION_COOKIE = 'erp_session';

/** 從 Cookie 標頭讀出指定 cookie；不存在回傳 null。不需要 cookie-parser。 */
export function readCookie(req: ErpRequest, name: string): string | null {
  const raw = req.headers.cookie;
  const header = Array.isArray(raw) ? raw.join('; ') : raw;
  if (!header) return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    const value = part.slice(eq + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return null;
}
