import type { Role } from '@erp/shared';

export interface BranchRole {
  /** null 只會出現在 HQ_ADMIN，代表所有分校。 */
  branchId: string | null;
  role: Role;
}

export interface CurrentUser {
  id: string;
  /** 顯示名稱；目前的登入方式無法取得時為 null。 */
  name: string | null;
  /**
   * 使用者在各分校的角色。null 代表目前的登入方式無法取得（開發模式），
   * 此時選單全部顯示，權限仍由後端把關。
   */
  roles: BranchRole[] | null;
}

/**
 * 登入方式。AuthProvider 只透過這個介面操作，換成正式登入（erp_session cookie）時
 * 只需新增一個實作並在 auth/index.ts 切換，頁面不用改。
 */
export interface AuthAdapter<LoginInput> {
  readonly mode: 'dev' | 'session';
  /** 頁面載入時還原登入狀態；未登入回傳 null。 */
  restore(): Promise<CurrentUser | null>;
  /** 登入；失敗丟出 ApiError。 */
  login(input: LoginInput): Promise<CurrentUser>;
  logout(): Promise<void>;
}
