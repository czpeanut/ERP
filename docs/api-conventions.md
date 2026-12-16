# API 慣例

> 擁有者：A0。所有後端 Agent 新增 API 時照這份文件做；範例見 `apps/api/src/core/branches/branches.controller.ts`。

## 路由

- 資源名稱用複數、kebab-case：`/students`、`/fee-plans`、`/class-schedules`。
- 子資源：`/classes/:classId/enrollments`。
- 動作（非 CRUD）用 `POST` 加動詞：`POST /payments/:id/reverse`、`POST /invoices/:id/void`。
- 「我的」資料：`/me/...`（例如 `/me/branches`）。
- 分校**不放在路徑或參數中**，一律由 `x-branch-id` 標頭指定、用 `@CurrentBranch()` 取得。

## 存取規則

每個 handler 都要有 `@Public()`、`@Authenticated()`、`@HqOnly()` 或 `@BranchScoped(...roles)` 其中之一，否則應用程式啟動失敗。見 `CLAUDE.md`。

## 請求驗證

- 請求 body 與 query 一律用 DTO 類別 + class-validator 宣告。
- 全域 `ValidationPipe` 設定為 `whitelist` + `forbidNonWhitelisted` + `transform`：
  - 帶了 DTO 未宣告的欄位 → 400。
  - query 字串會依 DTO 轉型（數字欄位需 `@Type(() => Number)`）。
- 共用驗證器（`apps/api/src/common/http/validators.ts`）：
  - `@IsTaipeiDate()`：`YYYY-MM-DD`
  - `@IsTwdAmount()`：整數元，0 ～ 1 億
  - `@IsMinuteOfDay()`：0 ～ 1440

## 資料格式

| 類型       | 格式                                          | 範例                         |
| ---------- | --------------------------------------------- | ---------------------------- |
| ID         | UUID 字串                                     | `"01a27db3-f2c8-713e-…"`     |
| 時間點     | ISO 8601（UTC）                               | `"2027-03-02T11:00:00.000Z"` |
| 日期       | 台北日期 `YYYY-MM-DD`                         | `"2027-03-02"`               |
| 每天的時刻 | 午夜起算分鐘數                                | `1140`（19:00）              |
| 金額       | 整數元，欄位名以 `Amount`、`Fee`、`Rate` 結尾 | `"totalAmount": 12000`       |
| 比例       | 萬分比，欄位名以 `BasisPoints` 結尾           | `"refundBasisPoints": 9000`  |
| 列舉       | 大寫字串，與 `@erp/shared` 一致               | `"PARTIALLY_PAID"`           |

## 列表與分頁

- 查詢 DTO 繼承 `PageQueryDto`：`?page=1&pageSize=20`，`pageSize` 上限 100。
- 回應：`{ items: T[], total: number, page: number, pageSize: number }`，用 `toPage()` 組成。
- OpenAPI 用 `@ApiPageResponse(ItemDto)` 宣告。
- 篩選欄位直接放在查詢 DTO；搜尋關鍵字統一叫 `q`。
- 排序：預設排序寫在程式裡；需要讓前端選擇時用 `sort=欄位` / `sort=-欄位`（遞減）。
- 很小、固定的集合（例如 `/me/branches`）可以不分頁，直接回傳陣列。

## 錯誤

所有非 2xx 回應的 body：

```json
{
  "statusCode": 409,
  "code": "SESSION_CONFLICT",
  "message": "老師在這個時段已有其他課程",
  "details": { "constraint": "sessions_teacher_no_overlap" }
}
```

- `code` 定義在 `@erp/shared` 的 `ErrorCode`，前端依 `code` 判斷，不要比對 `message`。
- `message` 是給使用者看的繁體中文；`details` 為選填的補充資訊。

| HTTP | code                   | 何時                                                   |
| ---- | ---------------------- | ------------------------------------------------------ |
| 400  | `VALIDATION_FAILED`    | DTO 驗證失敗；`details.errors` 是原因清單              |
| 401  | `UNAUTHENTICATED`      | 未登入                                                 |
| 403  | `FORBIDDEN`            | 沒有權限，或沒有該分校的權限                           |
| 404  | `NOT_FOUND`            | 找不到資料                                             |
| 409  | `SESSION_CONFLICT`     | 老師或教室時段重疊（資料庫 exclusion constraint）      |
| 409  | `CONFLICT`             | 其他期間重疊或狀態衝突                                 |
| 409  | `DUPLICATE`            | 唯一值重複；`details.constraint` 為約束名稱            |
| 409  | `LEDGER_IMMUTABLE`     | 修改或刪除帳務紀錄、收據重複作廢                       |
| 409  | `DAY_CLOSED`           | 營業日已日結仍要收款                                   |
| 422  | `CONSTRAINT_VIOLATION` | 違反 CHECK 或外鍵約束                                  |
| 500  | `INTERNAL`             | 未預期的錯誤（訊息不洩漏內部細節，詳情寫在伺服器 log） |

### 在模組中丟出錯誤

資料庫約束造成的錯誤**不用自己處理**，全域 filter 會轉換。業務規則的錯誤用 Nest 的 HttpException，body 帶 `code`：

```ts
import { ConflictException, UnprocessableEntityException } from '@nestjs/common';
import { ErrorCode } from '@erp/shared';

throw new ConflictException({ code: ErrorCode.CONFLICT, message: '班級已額滿' });
throw new UnprocessableEntityException({
  code: ErrorCode.CONSTRAINT_VIOLATION,
  message: '已有收款的帳單不可作廢',
  details: { invoiceId },
});
```

需要新的錯誤碼時，開「契約變更」Issue 給 A0。

## 模組間事件

見 `docs/schema.md`「模組間事件」。重點：用 `DomainEventBus.publish(tx, ...)` 發出、`@OnDomainEvent(...)` 訂閱，事件在發出者的交易內同步處理，不要直接用 `@OnEvent`。

## 改了 API 之後

```bash
pnpm openapi && pnpm --filter @erp/web api-types
```

把 `apps/api/openapi.json` 與 `apps/web/src/api/schema.d.ts` 一起提交；CI 會檢查。
