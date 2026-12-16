/**
 * 模組間的領域事件契約（擁有者：A0）。
 *
 * 模組之間不直接呼叫對方的內部程式；需要通知其他模組時，發出這裡定義的事件。
 * 新增或修改事件要開「契約變更」Issue 給 A0，並同步更新 docs/schema.md「模組間事件」。
 *
 * 交易語意：事件在**發出者的資料庫交易內同步處理**。
 * - 發出者以 `DomainEventBus.publish(tx, name, payload)` 發出，tx 是目前的 Prisma 交易。
 * - 訂閱者在同一個 tx 內寫入；任何訂閱者丟出錯誤，整個交易（包含發出者的寫入）都會回復。
 * - 因此訂閱者不可做外部 I/O（寄信、呼叫外部 API）；這類工作之後另以佇列處理。
 *
 * 所有時間欄位為 ISO 8601 字串（UTC），日期為台北日期 YYYY-MM-DD。
 */

/** 誰觸發了事件（稽核用）。系統排程觸發時為 null。 */
type Actor = { actorUserId: string | null };

export interface DomainEventMap {
  /** A3 發出：學生報名成功。A1 訂閱：依班級預設收費方案產生帳單（插班依 startSessionSeq 比例計費）。 */
  'enrollment.created': Actor & {
    enrollmentId: string;
    studentId: string;
    classId: string;
    branchId: string;
    /** 從第幾堂開始上（插班時大於 1）。 */
    startSessionSeq: number;
  };

  /** A3 發出：學生退班。Phase 2 由 A1 訂閱計算退費。 */
  'enrollment.withdrawn': Actor & {
    enrollmentId: string;
    studentId: string;
    classId: string;
    branchId: string;
    withdrawnAt: string;
  };

  /** A2 發出：課堂取消。Phase 1 尚無訂閱者；Phase 2 用來產生補課需求，Phase 3 用來通知家長。 */
  'session.cancelled': Actor & {
    sessionId: string;
    classId: string;
    branchId: string;
    seq: number;
    reason: string;
  };

  /** A2 發出：課堂改期、換老師或換教室。Phase 3 由通知模組訂閱。 */
  'session.rescheduled': Actor & {
    sessionId: string;
    classId: string;
    branchId: string;
    previous: SessionSlot;
    current: SessionSlot;
  };
}

export interface SessionSlot {
  startsAt: string;
  endsAt: string;
  teacherId: string;
  classroomId: string | null;
}

export type DomainEventName = keyof DomainEventMap;
