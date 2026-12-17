/**
 * API 錯誤碼。所有非 2xx 回應的 body 都是 ErrorResponse，前端依 code 判斷，不要比對 message 文字。
 * 格式與對應的 HTTP 狀態碼見 docs/api-conventions.md。
 */
export const ErrorCode = {
  VALIDATION_FAILED: 'VALIDATION_FAILED', // 400 請求格式或欄位驗證失敗
  UNAUTHENTICATED: 'UNAUTHENTICATED', // 401 未登入
  FORBIDDEN: 'FORBIDDEN', // 403 沒有權限（含分校權限）
  NOT_FOUND: 'NOT_FOUND', // 404
  SESSION_CONFLICT: 'SESSION_CONFLICT', // 409 老師或教室時段衝突
  CONFLICT: 'CONFLICT', // 409 其他資料衝突（例如費率生效期間重疊）
  DUPLICATE: 'DUPLICATE', // 409 唯一值重複
  LEDGER_IMMUTABLE: 'LEDGER_IMMUTABLE', // 409 帳務紀錄不可修改或刪除
  DAY_CLOSED: 'DAY_CLOSED', // 409 營業日已日結
  PLAN_LOCKED: 'PLAN_LOCKED', // 409 課表版本已送出校稿，不可修改排課
  CONSTRAINT_VIOLATION: 'CONSTRAINT_VIOLATION', // 422 違反資料規則
  INTERNAL: 'INTERNAL', // 500
} as const;
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export interface ErrorResponse {
  statusCode: number;
  code: ErrorCode;
  /** 給使用者看的繁體中文訊息。 */
  message: string;
  /** 補充資訊：驗證失敗的欄位、衝突的約束名稱等。 */
  details?: Record<string, unknown>;
}
