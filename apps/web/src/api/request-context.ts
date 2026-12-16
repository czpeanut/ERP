/**
 * API 請求共用的瀏覽器端狀態：目前分校、開發用登入身分、未登入時的處理。
 * 由 AuthProvider 與 BranchProvider 設定，api client 的 middleware 讀取。
 * 只在瀏覽器端設定：伺服器端的模組狀態會被所有請求共用，因此在伺服器端呼叫 setter 不會有作用。
 */
interface RequestContextState {
  branchId: string | null;
  devUserId: string | null;
}

const isServer = typeof window === 'undefined';
const state: RequestContextState = { branchId: null, devUserId: null };
let unauthenticatedHandler: (() => void) | null = null;

export const requestContext = {
  get(): Readonly<RequestContextState> {
    return state;
  },
  setBranchId(branchId: string | null) {
    if (isServer) return;
    state.branchId = branchId;
  },
  setDevUserId(userId: string | null) {
    if (isServer) return;
    state.devUserId = userId;
  },
  /** 任何 API 回應 401 時呼叫（例如 Session 過期），AuthProvider 會導回登入頁。 */
  onUnauthenticated(handler: (() => void) | null) {
    unauthenticatedHandler = handler;
  },
  notifyUnauthenticated() {
    unauthenticatedHandler?.();
  },
};
