# 前端（apps/web）

擁有者：A4。Next.js 16（App Router）＋ React 19 ＋ Tailwind 4 ＋ shadcn/ui ＋ TanStack Query。

## 目錄

```
src/
  api/
    schema.d.ts        自動產生（pnpm --filter @erp/web api-types），不要手改
    client.ts          型別安全的 API client（openapi-fetch），自動帶 x-branch-id
    errors.ts          ApiError、unwrap()、toApiError()
    request-context.ts 目前分校與開發用登入身分（瀏覽器端）
  app/
    login/             登入頁
    (app)/             需要登入的頁面（版面：側邊選單、分校切換、使用者選單）
  components/
    ui/                shadcn/ui 元件（pnpm dlx shadcn@3.5.0 add <name>）
    common/            共用元件：DataTable、PaginationBar、PageHeader、ErrorAlert、showErrorToast
    layout/            AppShell、SidebarNav、BranchSwitcher、UserMenu、RequireAuth
  lib/
    auth/              登入（AuthProvider、AuthAdapter）、權限判斷
    branch/            分校切換（BranchProvider、useBranch）
    navigation.ts      側邊選單與各功能的存取條件
    format.ts          金額、日期、時間的顯示格式
    labels.ts          列舉的中文名稱
```

## 寫新頁面

1. 在 `src/app/(app)/<功能>/page.tsx` 建立頁面（`'use client'`），並把 `lib/navigation.ts` 對應項目的 `ready` 改成 `true`。
2. 取資料用 TanStack Query + `unwrap()`：

   ```tsx
   const query = useQuery({
     queryKey: ['students', { q, page }],
     queryFn: async () => unwrap(await api.GET('/students', { params: { query: { q, page } } })),
   });
   ```

   - **不用**手動傳 `x-branch-id`：client 會自動帶入目前選定的分校。
   - 切換分校時，所有非 `['me', …]` 開頭的快取都會清掉，頁面也會重新掛載。
   - 只使用 `schema.d.ts` 的型別（`components['schemas']['StudentDto']`），不要手寫 API 型別。

3. 錯誤：頁面內用 `<ErrorAlert error={query.error} />`；送出表單、按鈕動作失敗用 `showErrorToast(error)`。
   兩者都直接顯示後端的 `message`，並列出 `details`（驗證原因、重複資料、衝突內容）。程式判斷一律用 `error.code`。
4. 列表用 `<DataTable>` + `<PaginationBar>`（對應 API 的 `{ items, total, page, pageSize }`）。
5. 金額用 `formatMoney()`（整數元、千分位），時間點用 `formatDateTime()`（台北時間）。不要用 `parseFloat`。

## 登入

`lib/auth/auth-provider.tsx` 透過 `AuthAdapter` 介面登入，目前只有開發用的 `devAuth`：

- 登入頁輸入使用者 ID，之後每個請求帶 `x-dev-user-id` 標頭（後端需 `DEV_AUTH=true`）。
- 使用者 ID 存在 localStorage 的 `erp.devUserId`；目前沒有「取得目前使用者」的 API，因此名稱與角色未知，**側邊選單會全部顯示**（權限仍由後端把關）。
- 任何 API 回應 401 都會導回登入頁，登入後回到原頁面（`/login?next=…`）。

正式登入（A3 #5：`POST /auth/login`、`POST /auth/logout`、`GET /auth/me`，`erp_session` cookie）合併後，
新增 `lib/auth/session-auth.ts` 實作 `AuthAdapter`、在 `auth-provider.tsx` 切換即可，頁面不用改。

### E2E 測試（A5）

開發模式下可略過登入頁，直接寫入 localStorage：

```ts
await page.addInitScript(
  ([userId, branchId]) => {
    localStorage.setItem('erp.devUserId', userId);
    localStorage.setItem('erp.branchId', branchId);
  },
  [user.id, branch.id],
);
await page.goto('/');
```

也可以走登入頁：`getByLabel('使用者 ID')` 填入 ID 後按 `getByRole('button', { name: '登入' })`。
分校切換器：`getByTestId('branch-switcher')`（只有一個分校時顯示為 `current-branch` 文字）；
登出：`getByTestId('user-menu')` → `getByRole('menuitem', { name: '登出' })`；錯誤區塊：`getByTestId('error-alert')`。
