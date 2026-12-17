/**
 * 本機儲存（localStorage）。私密視窗或停用儲存時存取會丟錯，一律包在 try/catch，
 * 讀不到就當作沒有值。
 */
export const STORAGE_KEYS = {
  /** 目前選定的分校 ID */
  branchId: 'erp.branchId',
  /** 團隊負責人目前選定的團隊 ID */
  teamId: 'erp.teamId',
  /** 開發模式登入的使用者 ID（x-dev-user-id） */
  devUserId: 'erp.devUserId',
} as const;

export function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // 無法儲存時只影響「重新整理後記得」，不影響本次操作
  }
}
