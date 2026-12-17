import { ErrorCode, type ErrorResponse } from '@erp/shared';

/**
 * API 錯誤。`message` 是後端給使用者看的繁體中文訊息，直接顯示即可；
 * 程式判斷一律用 `code`，不要比對 message 文字。
 */
export class ApiError extends Error implements ErrorResponse {
  readonly statusCode: number;
  readonly code: ErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(body: ErrorResponse) {
    super(body.message);
    this.name = 'ApiError';
    this.statusCode = body.statusCode;
    this.code = body.code;
    this.details = body.details;
  }

  /** 衝突類錯誤（409），畫面上應顯示衝突內容。 */
  get isConflict(): boolean {
    return this.statusCode === 409;
  }
}

const KNOWN_CODES = new Set<string>(Object.values(ErrorCode));

function isErrorResponse(value: unknown): value is ErrorResponse {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.statusCode === 'number' &&
    typeof v.code === 'string' &&
    KNOWN_CODES.has(v.code) &&
    typeof v.message === 'string'
  );
}

/** 把任何錯誤（API 回應、網路錯誤、程式錯誤）轉成 ApiError，畫面只需處理一種錯誤。 */
export function toApiError(error: unknown, status?: number): ApiError {
  if (error instanceof ApiError) return error;
  if (isErrorResponse(error)) return new ApiError(error);
  if (error instanceof TypeError) {
    // fetch 失敗（伺服器沒回應、CORS、斷線）
    return new ApiError({
      statusCode: 0,
      code: ErrorCode.INTERNAL,
      message: '無法連線到伺服器，請確認網路後再試一次',
    });
  }
  return new ApiError({
    statusCode: status ?? 500,
    code: ErrorCode.INTERNAL,
    message: '系統發生未預期的錯誤，請稍後再試',
  });
}

interface FetchResult<T> {
  data?: T;
  error?: unknown;
  response: Response;
}

/**
 * 取出 openapi-fetch 的回應資料；失敗時丟出 ApiError。
 *
 * ```ts
 * const students = unwrap(await api.GET('/students', { params: { query: { q } } }));
 * ```
 */
export function unwrap<T>(result: FetchResult<T>): T {
  if (result.error !== undefined || !result.response.ok) {
    throw toApiError(result.error, result.response.status);
  }
  return result.data as T;
}
