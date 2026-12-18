# 資料模型說明（v1）

> 擁有者：A0。資料表定義以 [`packages/db/prisma/schema.prisma`](../packages/db/prisma/schema.prisma) 為準，本文件說明設計理由與 Prisma 無法表達的約束。

## 範圍：全公司共用 vs. 分校層級

| 範圍                             | 資料表                                                                                                                                                              | 說明                                                                   |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 全公司共用                       | `users`、`teachers`、`students`、`guardians`、`courses`、`brands`、`regions`、`areas`、`teams`                                                                      | 學生可在多個分校報名，不重複建檔；老師可在多個分校授課；課程由總部定義 |
| 分校層級（有 `branchId`）        | `classes`、`classrooms`、`sessions`、`enrollments`、`invoices`、`payments`、`receipts`、`refunds`、`adjustments`、`daily_closes`、`refund_rules`、`payroll_periods` | 查詢必須以 `@CurrentBranch()` 過濾                                     |
| 可選分校（`branchId` 可為 null） | `discount_rules`、`holidays`、`teacher_availabilities`、`user_branch_roles`                                                                                         | null 表示所有分校適用                                                  |

`sessions.branchId`、`enrollments.branchId` 是由 `classes` 冗餘而來，讓分校範圍查詢與約束不必 join。建立時必須與所屬班級一致。

## 主要關係

```
Branch ─ BranchSetting（交通緩衝分鐘數、繳費期限）
       ─ RefundRule ─ RefundRuleTier
       ─ Class ─ ClassSchedule（週期規則）─ 展開成 → Session ─ Attendance
               ─ FeePlan ─ FeePlanItem
               ─ Enrollment（Student × Class）
       ─ Invoice ─ InvoiceLine
                 ─ PaymentAllocation ─ Payment ─ Receipt
                 ─ Adjustment
       ─ Refund
       ─ DailyClose
       ─ PayrollPeriod ─ PayrollLine（一堂課一筆）

Teacher ─ TeacherAvailability / TeacherAvailabilityException
        ─ TeacherRate（× Course 或 × Class）
        ─ LeaveRequest ─ Substitution（Session 的代課）

User ─ UserBranchRole（User × Branch × Role）
     ─ UserSession（登入 Session）

Brand ─ Branch                      （一間分校一個品牌）
Region ─ Area ─ Branch               （區域 → 縣市區 → 分校）
       ─ Team ─ TeamMember ─ Teacher （團隊 = 區域 × 學制 × 學科；負責人 Team.leaderId）
Teacher ─ TeacherArea ─ Area         （老師可上課的縣市區）

Branch ─ SchedulePlan（一學期一份課表版本）─ Class（Class.planId）
                                          ─ SchedulePreference（7 天 × 早／午／晚的排課意願）
                                          ─ PlanComment（署名校稿意見）
                                          ─ PlanTeamReview（× Team）／PlanTeacherReview（× Teacher）
       ─ BranchClosedSlot（每週固定不營業時段）
```

### 組織與角色

客戶需求的整理見 [client-requirements.md](client-requirements.md)。

| 角色             | `user_branch_roles`  | 範圍                                                              |
| ---------------- | -------------------- | ----------------------------------------------------------------- |
| `HQ_ADMIN`       | `branchId` 為 null   | 全部（教務主任）                                                  |
| `REGION_MANAGER` | 負責的每間分校各一筆 | 被指派的分校；`@BranchScoped()` 不限角色的 API 都可使用           |
| `TEAM_LEADER`    | `branchId` 為 null   | 負責的團隊（`teams.leaderId`），用 `@TeamScoped()` 與 `x-team-id` |
| `VENDOR`         | `branchId` 為 null   | 廠商（書務，之後實作）                                            |
| 其他             | 每間分校各一筆       | 該分校                                                            |

- 老師原則上只屬於一個主要團隊（`team_members.isPrimary`），例外可兼任其他團隊。
- 設定團隊負責人時自動加上 `TEAM_LEADER` 角色；移除負責人不會自動拿掉角色。

### 課表版本與校稿流程

一間分校一學期一份 `SchedulePlan`，班級以 `Class.planId` 掛在版本底下（沒有版本的班級維持原本的行為）。

| 狀態            | 誰能改版本內的班級與排課規則 | 其他                                                                                                     |
| --------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------- |
| `DRAFTING`      | 只有總部                     | 分校填排課意願（`schedule_preferences`）                                                                 |
| `BRANCH_REVIEW` | 沒有人（trigger 擋下）       | 分校、總部寫署名校稿意見                                                                                 |
| `TEAM_REVIEW`   | 沒有人（trigger 擋下）       | 每個有講師排在版本中的團隊一筆 `plan_team_reviews`；團隊負責人開放講師校稿、講師回覆、團隊負責人勾選完成 |
| `FINALIZED`     | 沒有人（trigger 擋下）       | 可以展開課堂（sessions generate）、升級到下一學年                                                        |

- 校稿中要修改時，總部把版本退回 `DRAFTING`；團隊校稿與講師回覆一併清除。
- 講師端只看得到已開放講師校稿（`teacherReviewOpenedAt`）或已定稿的版本，其他一律顯示「排課中」。
- 升級：國三、高三（`grade = 3`）不複製，其餘班級 `grade + 1`、沿用排課規則，記錄 `previousClassId`。
- 結轉學生：升級建立的班級開班後，`POST /classes/:classId/enrollments/carry-over` 把上一學年班級在讀或已結業的學生報名進來（走一般報名流程，各自產生帳單）。
- 定稿後可下載分校課表 PDF（含講師聯絡方式）與講師邀課函 PDF（含班主任聯絡方式）。

### 通知與排程

- `NotificationsService.notify(tx, …)`（`apps/api/src/common/notifications`）在呼叫端的交易內寫入站內通知（`notifications`）與待寄信件（`email_outbox`）；交易回復時通知也不會送出。
- `dedupeKey` 避免排程提醒重複發送（實際鍵為 `${dedupeKey}:${userId}`）。
- `JobsService` 是簡單的排程器：模組在 `onModuleInit` 註冊；測試環境（`VITEST`）或 `JOBS_DISABLED=true` 不自動執行，總部可用 `POST /admin/jobs/:name/run` 手動觸發。
- 寄信排程（`email-sender`）：設定 `SMTP_URL` 與 `MAIL_FROM` 才會真的寄出，否則只寫日誌並標記已寄出。信中連結以 `APP_URL` 為前綴。

### 書務與廠商

- `Vendor`：廠商。廠商帳號是有 `VENDOR` 角色、`users.vendorId` 指向廠商的使用者，登入後進入廠商入口（`@VendorScoped()`／`@CurrentVendor()`；總部可帶 `x-vendor-id` 檢視）。
- `Book`：團隊負責人每學期（`term`，例如 `2027F`）為各年級設定的書單，指定廠商。分校叫書時看得到所屬地區團隊的書。每年 4 月、12 月排程提醒團隊負責人設定下學期書單。
- `BookOrder`：叫書（`INITIAL`）或補書（`RESTOCK`），依廠商拆單。狀態 `ORDERED → IN_PRODUCTION`（廠商確認並填預計送出日）`→ DELIVERED`（廠商標記送達）；`ORDERED` 時分校可取消。講師叫書記錄 `teacherId`，只看得到自己的單。每一步都通知對方（站內與 Email）。
- `BookMovement`：分校書庫的進出。送達時自動產生 `RECEIVED`／`RESTOCKED`；分校輸入 `ISSUED`（負數為學生退回）。目前庫存 = 未結清紀錄的加總，發書不可使剩餘小於 0。
- `BookSettlement`：「入庫並記錄」。把一本書目前未結清的紀錄結清（填入 `settlementId`），剩餘數量以 `CARRIED_FORWARD` 結轉為下一期期初。紀錄保留在系統，可匯出 Excel。

### 任務與數據回報

- `Task` + `TaskAssignment`：任務的負責對象是分校（班主任或行政任一人繳交）、團隊（負責人繳交）或個人（講師），三者擇一。可指派的範圍：總部 → 任何分校或團隊；區主任 → 自己被指派的分校；團隊負責人 → 自己團隊的講師（`GET /tasks/targets`）。建立時填多個截止時間會建立多筆任務（定期繳交，例如每年 10 月底、12 月中、2 月初）。排程 `task-reminders`：截止前兩週通知負責人，逾期未繳通知指派者（各一次）。
- `ReportForm`：數據回報表（名稱、週期 `WEEKLY`／`MONTHLY`、起始日、項目、分校）。期別以起始日表示：週報從起始日每 7 天一期，月報為每月 1 日；去年同期為 52 週前／去年同月。分校每期回報一次（`ReportSubmission` + `ReportValue`，可修改），自動與上一期、去年同期比較。移除的項目改為停用，歷史數據保留。排程 `report-reminders` 在上一期結束後提醒未回報的分校；區主任也可手動提醒。
- `TeacherMonthlyReport`：講師每月（`month` 為該月 1 日）為所屬團隊繳交在籍、試聽、留班人數。團隊負責人看各講師與團隊加總、去年同月、12 個月趨勢；總部「數據統整」依區域、學制看團隊與講師排名（依在籍人數），並標示落後去年同月。排程 `monthly-report-reminders` 在每月 1～7 日提醒還沒繳交上個月月報的講師。

## 重要設計

### 按期收費與插班

- `Class.totalSessions` 是整期總堂數，是插班比例計費與退費計算的分母。
- 插班時 `Enrollment.startSessionSeq` 記錄從第幾堂開始上；應收 = `prorateByRemainingSessions(項目金額, 剩餘堂數, 總堂數)`，只套用在 `FeePlanItem.prorate = true` 的項目（教材費通常不按比例）。
- 每班恰有一個預設收費方案（`FeePlan.isDefault`），報名時自動開帳單使用；資料庫以 partial unique index 保證每班最多一個。
- `Invoice.feePlanId` 記錄帳單依哪個方案開立（手動開立、續班批次、資料轉移可為 null）。被帳單使用的方案不可刪除（外鍵 `RESTRICT`），也不可修改項目，只能新增新方案。
- 轉班：原報名 `status = TRANSFERRED`、`transferredToId` 指向新報名；差額以新帳單或退費處理。

### 帳務（分錄式）

- `Invoice.totalAmount` 在建立時寫入，等於明細加總；之後的變動透過 `Adjustment`（核准後才計入）。
- 已收金額 = 該帳單所有 `PaymentAllocation.amount` 加總。`Invoice.status` 是由這些紀錄推導出的快取欄位。
- 收款沖正：新增一筆負數 `Payment`，`reversalOfId` 指向原收款，並建立對應的負數 `PaymentAllocation`。
- 收據編號：`<分校代碼>-<年度>-<6 位流水號>`，例如 `TPE-01-2027-000123`。取號時在同一個交易中對 `receipt_sequences` 該列 `SELECT … FOR UPDATE`，確保連號不跳號。

### 退費規則

- 每個分校各自設定，可有多個版本（`effectiveFrom`／`effectiveTo`）。
- `RefundRuleTier` 依 `seq` 由小到大比對，第一個符合的區間生效；都不符合則不退費。
  - `BEFORE_START`：開課前
  - `ELAPSED_AT_MOST`：已上堂數 ÷ 總堂數 ≤ `elapsedNum ÷ elapsedDen`
- 退費金額 = `applyBasisPoints(已繳金額, refundBasisPoints)`，計算依據寫入 `Refund.calculationDetail`，主管核准後才成立。
- seed 中的規則是**範本**，上線前必須依各縣市規定核對。

### 鐘點費

- 查找順序：`TeacherRate`（老師 × 班級）→ `TeacherRate`（老師 × 課程）→ `Course.defaultHourlyRate`。
- 以該堂課的日期比對 `effectiveFrom`／`effectiveTo`；調薪新增一筆，不修改舊費率。
- 代課那一堂：鐘點費歸 `Substitution.substituteTeacherId`，用**代課老師**的費率查找。
- `PayrollLine.amount = mulDivRoundHalfUp(hourlyRate, minutes, 60)`；`hourlyRate` 與 `teacherRateId` 一併寫入，事後費率變動不影響已結算的資料。

### 登入與 Session

- 密碼以 argon2id 雜湊（`@node-rs/argon2`），存在 `User.passwordHash`。
- 登入成功建立 `UserSession`：cookie `erp_session` 只存隨機 token，資料庫只存 `SHA-256(token)`（`tokenHash`）。
- 登出、帳號停用、改密碼時寫入 `revokedAt`，Session 立即失效；`expiresAt` 為絕對到期時間，`lastSeenAt` 供滑動逾時。
- 連續登入失敗累計在 `User.failedLoginCount`，達 5 次設定 `lockedUntil`（15 分鐘）；成功登入後歸零。
- 接入方式：A3 在 `core/auth` 實作 `SessionAuthenticator`，於 `onModuleInit` 呼叫 `AuthenticationService.registerSessionAuthenticator`。權限守衛不用改。

### 時間

- 時間點：`timestamptz`（UTC）。日期：`date`（台北日期）。每天的時刻：午夜起算的分鐘數。
- `weekday`：0 = 星期日 … 6 = 星期六。

## 資料庫層約束

寫在 [`migrations/*_constraints_and_ledger_guards/migration.sql`](../packages/db/prisma/migrations) 與之後的 migration（例如 `*_organization_constraints`），測試在 [`packages/db/src/constraints.test.ts`](../packages/db/src/constraints.test.ts)。

| 約束                                  | 內容                                                                                                                      |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `sessions_teacher_no_overlap`         | 同一老師未取消的課堂時間不可重疊（跨分校）                                                                                |
| `sessions_classroom_no_overlap`       | 同一教室未取消的課堂時間不可重疊                                                                                          |
| `teacher_rates_target_chk`            | 費率必須指定課程或班級其中之一                                                                                            |
| `teacher_rates_*_no_overlap`          | 同一老師同一課程（或班級）的費率生效期間不可重疊                                                                          |
| `fee_plans_one_default_per_class`     | 每班最多一個預設收費方案（partial unique index）                                                                          |
| `invoices_feePlanId_fkey`             | 已被帳單使用的收費方案不可刪除（`ON DELETE RESTRICT`）                                                                    |
| `user_branch_roles_branch_scope_chk`  | HQ_ADMIN、TEAM_LEADER、VENDOR 不可指定分校，其他角色必須指定；不綁分校的角色不可重複                                      |
| `team_members_one_primary`            | 每位老師最多一個主要團隊（partial unique index）                                                                          |
| `teams_regionId_schoolLevel_subject`  | 同一區域、學制、學科只有一個團隊                                                                                          |
| `classes_plan_guard` trigger          | 班級與課表版本必須同一分校；版本不在排課中時，排課欄位不可改、不可新增或刪除班級（`ERP_PLAN_LOCKED` → 409 `PLAN_LOCKED`） |
| `class_schedules_plan_guard` trigger  | 版本不在排課中時，班級的排課規則不可新增、修改、刪除                                                                      |
| `plan_comments_immutable` trigger     | 校稿意見送出後不可修改                                                                                                    |
| `classes_grade_chk`                   | 年級 1–3                                                                                                                  |
| 時段 CHECK                            | `weekday` 0–6、`startMinute < endMinute ≤ 1440`、`startsAt < endsAt`                                                      |
| 金額 CHECK                            | 收費項目不可為負、收款與沖帳金額不可為 0、折扣萬分比 ≤ 10000 等                                                           |
| `refund_rule_tiers_chk`               | 區間種類與 `elapsedNum`／`elapsedDen` 的組合必須合法                                                                      |
| `*_immutable` trigger                 | `invoice_lines`、`payments`、`payment_allocations`、`daily_closes` 不可 UPDATE／DELETE                                    |
| `receipts_one_active_per_payment`     | 同一筆收款最多一張有效（未作廢）收據；作廢後可補開新編號（partial unique index）                                          |
| `receipts_void_only` trigger          | 收據只能作廢一次，不可改其他欄位、不可刪除                                                                                |
| `payments_reject_after_close` trigger | 已日結的分校營業日不可新增收款                                                                                            |
| `book_movements_guard` trigger        | 書庫紀錄不可刪除；只能在結清時把 `settlementId` 從空值填入一次（`ERP_CONFLICT` → 409 `CONFLICT`）                         |
| `book_settlements_immutable` trigger  | 入庫結清紀錄不可修改或刪除                                                                                                |
| `task_assignments_one_target_chk`     | 任務對象只能是分校、團隊、個人其中之一；同一任務同一對象不可重複（partial unique index）                                  |
| `teacher_monthly_reports_*_chk`       | 月報的月份必須是 1 日；人數不可為負                                                                                       |
| 書務 CHECK                            | 書的年級 1–3、單價不可為負；叫書數量 > 0；書庫異動數量不可為 0，只有發書可以是負數                                        |

應用層檢查（不在資料庫）：

- 老師同一天跨分校上課的交通緩衝（`BranchSetting.travelBufferMinutes`，用 `violatesBuffer`）
- 課堂是否落在老師可授課時段內
- 學生同時段重複報名
- 排課規則不可落在分校的不營業時段（`branch_closed_slots`）
- 課表版本內的班級只有總部可以修改；定稿後才能展開課堂

## 模組間事件

定義在 [`apps/api/src/common/events/domain-events.ts`](../apps/api/src/common/events/domain-events.ts)（擁有者：A0）。

**交易語意**：事件在發出者的資料庫交易內**同步**處理。

- 發出：`await bus.publish(tx, 'enrollment.created', payload)`，`tx` 是目前的 Prisma 交易。
- 訂閱：`@OnDomainEvent('enrollment.created') async handle(event: DomainEvent<'enrollment.created'>)`，寫入一律用 `event.tx`。
- 任何訂閱者丟出錯誤 → `publish` 丟出同一個錯誤 → 整個交易回復（發出者的寫入也不保留）。報名成功就一定有帳單，不會有一半成功的狀態。
- 訂閱者不可做外部 I/O（寄信、呼叫外部 API）；這類工作之後以佇列另外處理。
- 不要直接用 `@OnEvent`：它預設會吞掉錯誤，交易不會回復。ESLint 會擋下 `@nestjs/event-emitter` 的直接使用。

| 事件                   | 發出者                  | 訂閱者                           | 內容                                                                                 |
| ---------------------- | ----------------------- | -------------------------------- | ------------------------------------------------------------------------------------ |
| `enrollment.created`   | A3 報名                 | A1：依預設收費方案產生帳單       | `enrollmentId`、`studentId`、`classId`、`branchId`、`startSessionSeq`、`actorUserId` |
| `enrollment.withdrawn` | A3 退班                 | Phase 2：A1 計算退費             | `enrollmentId`、`studentId`、`classId`、`branchId`、`withdrawnAt`、`actorUserId`     |
| `session.cancelled`    | A2 取消課堂             | Phase 2：補課需求；Phase 3：通知 | `sessionId`、`classId`、`branchId`、`seq`、`reason`、`actorUserId`                   |
| `session.rescheduled`  | A2 改期／換老師／換教室 | Phase 3：通知                    | `sessionId`、`classId`、`branchId`、`previous`、`current`、`actorUserId`             |

## 資料轉移

- `ImportBatch`：每次匯入一筆，記錄來源檔的 SHA-256、成功與失敗筆數、錯誤清單。
- `LegacyIdMap`：舊系統 ID → 新系統 ID。匯入前先查這張表，已匯入過的資料只更新不新增，因此可重複執行。
