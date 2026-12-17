# 帳務模組（billing）

擁有者：A1。資料表與共用規則見 [`docs/schema.md`](../../../../docs/schema.md)「帳務（分錄式）」。

## 目錄

| 路徑                              | 內容                                               |
| --------------------------------- | -------------------------------------------------- |
| `billing.service.ts`              | 對其他模組公開的項目（只能從這裡 import）          |
| `fee-plans/`                      | 收費方案（按期）與收費項目（#12）                  |
| `invoices/`                       | 帳單：報名後自動開立、查詢、作廢（#13）            |
| `invoices/enrollment-invoicer.ts` | `enrollment.created` 訂閱者                        |
| `invoices/invoice-calc.ts`        | 明細計算（插班比例）與狀態推導，純函式             |
| `payments/`                       | 收款、沖帳、沖正（#14）                            |
| `receipts/`                       | 收據開立、作廢、PDF（#15）                         |
| `shared/`                         | 模組內共用：錯誤、日期、advisory lock              |
| `testing.ts`                      | 測試用：清除帳務資料（暫停只新增不修改的 trigger） |

## 收費方案

- 每班恰有一個預設方案；第一個方案一律為預設，預設方案不能刪除。
- 項目的 `prorate` 未指定時：學費（`TUITION`）為 `true`，其他為 `false`。
- 已被帳單使用（有帳單的 `feePlanId` 指向它）的方案不可刪除、不可修改項目，只能新增新方案；同班其他方案不受影響。
- 資料庫有 partial unique index `fee_plans_one_default_per_class`，保證每班最多一個預設方案。

## 帳單

### 開立時機

報名（`enrollment.created`）在**同一個交易內**依班級的預設方案開立，並在 `Invoice.feePlanId` 記錄使用的方案；開立失敗則整筆報名回復。
班級沒有預設方案時拒絕報名（409 `CONFLICT`）。

### 金額

- 從第 1 堂開始：每個項目收全額。
- 插班（`startSessionSeq > 1`）：剩餘堂數 = `totalSessions − startSessionSeq + 1`；
  `prorate = true` 的項目為 `prorateByRemainingSessions(金額, 剩餘堂數, 總堂數)`，四捨五入到元；
  `prorate = false` 的項目收全額。例：12 堂從第 5 堂起、學費 10,000 → 6,667。
- `totalAmount` = 明細加總，開立時寫入；之後的變動用調整單（`Adjustment`，核准後計入）。

### 編號

`INV-<年度>-<6 位流水號>`，例如 `INV-2027-000123`。

- 分校內唯一，各分校各自從 `000001` 起編，每年重新起算；年度為開立當下的台北年度。
- 取號時以 advisory lock 鎖定「分校 × 年度」並取目前最大號 + 1；開立失敗時交易回復，號碼不被占用，所以不跳號。
- 帳單不刪除（只能作廢），作廢的號碼不重用。

### 繳費期限

開立日（台北日期）+ 分校設定的 `invoiceDueDays`（`BranchesService.findInfo`；分校沒有設定時為 7 天）。

### 狀態

`Invoice.status` 是推導結果的快取（`computeBalance`）：

- 應收 = `totalAmount` + 已核准調整；已收 = 所有沖帳（含沖正的負數沖帳）加總。
- `VOID` 保持不變；已收 ≥ 應收 → `PAID`；已收 > 0 → `PARTIALLY_PAID`；否則 `OPEN`。

### 作廢

需填原因；已收不為 0 的帳單不可作廢（先沖正收款）。作廢寫入 `voidReason`，明細不變。

## 收款與沖帳

- `POST /payments`：付款方式、金額（正整數）、營業日（未指定為今天，不可晚於今天）、沖帳明細。
- 一筆收款可沖多張帳單；沖帳合計 ≤ 收款金額，剩下的是預收款（`unallocatedAmount`）。
- 每張帳單的沖帳 ≤ 未付餘額；已作廢的帳單不可沖帳；同一張帳單在一筆收款中只能出現一次。
- 付款學生：有指定就用；否則若沖帳的帳單都屬於同一位學生則自動帶入；兄弟姊妹合併繳費時填家長。
- 收款、沖帳、帳單狀態更新在同一個交易內；以 `SELECT … FOR UPDATE` 鎖定相關帳單，同一張帳單的收款、沖正、作廢依序處理。
- 已日結的營業日不可收款：資料庫 trigger 擋下，回 409 `DAY_CLOSED`。

### 沖正

`POST /payments/:id/reverse { reason }`：新增一筆負數收款（`reversalOfId` 指向原收款、`note` 為原因）與對應的負數沖帳，帳單狀態隨之回復。原收款不修改。一筆收款只能沖正一次（`reversalOfId` 唯一），沖正紀錄本身不能再沖正。沖正歸屬的營業日預設為今天（原營業日可能已日結）。

## 收據

- 每筆收款（正數）在**同一個交易內**自動開立一張收據；沖正收款不開收據，原收據在同一個交易內自動作廢（原因「收款沖正：…」）。
- 編號 `<分校代碼>-<年度>-<6 位流水號>`，例如 `TPE-01-2027-000123`；年度為開立當下的台北年度，各分校各自連號。
- 取號：同一個交易內 `INSERT … ON CONFLICT DO NOTHING` 建立 `receipt_sequences`（分校 × 年度）計數器，再 `SELECT … FOR UPDATE` 鎖定後遞增。收款失敗時計數器一起回復，不跳號。
- 收據不可刪除、只能作廢一次（trigger 強制）。手動作廢（`POST /receipts/:id/void { reason }`）只限分校主任，用於列印錯誤等情況：收款本身不受影響，作廢的編號不重用。要退回收款請沖正。
- 補開（`POST /payments/:id/reissue-receipt`，只限分校主任）：收款的收據作廢後，開立一張新編號的收據，舊收據維持作廢。收款仍有有效收據、已被沖正或本身是沖正紀錄時 409。每筆收款最多一張有效收據，由 partial unique index `receipts_one_active_per_payment` 保證（#68）。收款 DTO 的 `receipt` 是目前有效的收據，`receipts` 是全部歷史。
- `GET /receipts/:id/pdf`：A4 收據，含補習班名稱、地址電話、收據編號、學生、付款方式、營業日、項目（帳單明細與帳單編號）、合計與金額大寫；作廢的收據加上「作廢」標記與原因。
- PDF 由 `receipts/receipt-pdf.ts` 以 pdfkit 產生，字型為內附的 Noto Sans TC（`common/pdf/fonts`，#70），pdfkit 只內嵌用到的字（子集），收據約 20 KB，在沒有中文字型的手機與印表機上也能正確顯示。
- 分校代碼、名稱、地址電話透過 A3 的 `BranchesService.findInfo` 取得。

## 測試資料清除

`testing.ts` 的 `purgeBillingData` 以 `SET LOCAL session_replication_role = replica` 暫停帳務保護 trigger 後刪除測試資料，**只能在測試中使用**，而且需要資料庫超級使用者（CI 與 docker compose 的 `erp` 是）。本機用非超級使用者連線時清除會失敗。

正式環境的 API **絕不可用超級使用者連線**：超級使用者可以用同樣方式繞過「只新增不修改」與「已日結不可收款」的 trigger。
