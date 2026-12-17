import { rangesOverlap, type TimeRange, violatesBuffer } from '@erp/shared';
import { type AvailabilitySlot, isWithinAvailability } from '../availability/expand-availability';
import { utcToTaipeiMinute } from '../shared/dates';

export const CONFLICT_TYPES = [
  'TEACHER_OVERLAP',
  'CLASSROOM_OVERLAP',
  'TRAVEL_BUFFER',
  'OUTSIDE_AVAILABILITY',
  'STUDENT_OVERLAP',
] as const;
export type ConflictType = (typeof CONFLICT_TYPES)[number];

/** 要檢查的候選課堂（尚未寫入，或要改期的既有課堂的新時段）。 */
export interface CandidateSlot {
  branchId: string;
  classId: string;
  teacherId: string;
  classroomId: string | null;
  startsAt: Date;
  endsAt: Date;
  /** 堂次；有值時只算從這堂以前就開始上的學生（插班生不算較早的堂次）。 */
  seq?: number;
}

/** 資料庫中未取消的課堂。 */
export interface ExistingSession extends CandidateSlot {
  id: string;
}

/** 與候選課堂衝突的對象：既有課堂，或同一批的另一個候選課堂。 */
export type ConflictWith =
  | { kind: 'SESSION'; session: ExistingSession }
  | { kind: 'CANDIDATE'; candidateIndex: number; candidate: CandidateSlot };

export interface Conflict {
  type: ConflictType;
  /** 衝突的候選課堂在輸入陣列中的位置。 */
  candidateIndex: number;
  with: ConflictWith | null;
  /** 違反交通緩衝時要求的分鐘數。 */
  bufferMinutes?: number;
  /** 學生衝堂時，同時段已有其他課的學生。 */
  studentIds?: string[];
}

/** 候選課堂時段內，有學生已有的其他課（一堂其他課一筆）。 */
export interface StudentClash {
  candidateIndex: number;
  studentIds: string[];
  session: ExistingSession;
}

/** 在讀報名：學生從第幾堂開始上。 */
export interface RosterEntry {
  studentId: string;
  startSessionSeq: number;
}

export interface StudentEnrollment extends RosterEntry {
  classId: string;
}

export interface StudentClashInput {
  candidates: readonly CandidateSlot[];
  /** 候選課堂所屬班級的在讀名單。 */
  rosterByClass: ReadonlyMap<string, readonly RosterEntry[]>;
  /** 這些學生在其他班級（所有分校）的在讀報名。 */
  otherEnrollments: readonly StudentEnrollment[];
  /** 這些其他班級在檢查期間內未取消的課堂（含堂次）。 */
  otherSessions: readonly (ExistingSession & { seq: number })[];
}

/**
 * 學生同時段有其他課：候選課堂的學生（插班生只算開始上課後的堂次）
 * 在其他班級有時段重疊、而且他已經開始上的課堂。
 */
export function findStudentClashes(input: StudentClashInput): StudentClash[] {
  const startSeq = new Map<string, number>();
  for (const e of input.otherEnrollments)
    startSeq.set(`${e.studentId}:${e.classId}`, e.startSessionSeq);

  const out: StudentClash[] = [];
  input.candidates.forEach((c, i) => {
    const attendees = (input.rosterByClass.get(c.classId) ?? []).filter(
      (r) => c.seq === undefined || r.startSessionSeq <= c.seq,
    );
    if (attendees.length === 0) return;
    for (const s of input.otherSessions) {
      if (s.classId === c.classId || !rangesOverlap(range(c), range(s))) continue;
      const studentIds = attendees
        .filter((a) => {
          const from = startSeq.get(`${a.studentId}:${s.classId}`);
          return from !== undefined && from <= s.seq;
        })
        .map((a) => a.studentId);
      if (studentIds.length > 0) out.push({ candidateIndex: i, studentIds, session: s });
    }
  });
  return out;
}

export interface DetectInput {
  candidates: readonly CandidateSlot[];
  /** 相關老師與教室在檢查期間內未取消的課堂（已排除要改期的課堂本身）。 */
  existing: readonly ExistingSession[];
  /** 每位老師在檢查期間內展開後的可授課時段。 */
  availability: ReadonlyMap<string, readonly AvailabilitySlot[]>;
  /** 兩個分校之間的交通緩衝分鐘數。 */
  bufferMinutes: (branchA: string, branchB: string) => number;
  studentClashes?: readonly StudentClash[];
}

const range = (s: CandidateSlot): TimeRange => ({ start: s.startsAt, end: s.endsAt });
const taipeiDate = (d: Date) => utcToTaipeiMinute(d).date;

/**
 * 找出候選課堂的所有衝突（不是只回第一個）：
 * - 老師時段重疊（跨分校），教室時段重疊：比對既有課堂與同一批的其他候選課堂。
 * - 交通緩衝：老師同一天（台北日期）在不同分校上課，兩堂間隔少於緩衝分鐘數（已重疊的不重複回報）。
 * - 超出老師可授課時段：課堂必須完全落在老師於該分校（或「任何分校」）的可授課時段內。
 * - 學生同時段有其他課：由呼叫端提供。
 *
 * 資料庫的 exclusion constraint 是最後防線；寫入前應先用這裡的結果擋下。
 */
export function detectConflicts(input: DetectInput): Conflict[] {
  const conflicts: Conflict[] = [];
  const { candidates, existing } = input;

  candidates.forEach((c, i) => {
    const r = range(c);
    const others: ConflictWith[] = [
      ...existing.map((s) => ({ kind: 'SESSION' as const, session: s })),
      ...candidates.flatMap((o, j) =>
        j === i ? [] : [{ kind: 'CANDIDATE' as const, candidateIndex: j, candidate: o }],
      ),
    ];

    for (const w of others) {
      const o = w.kind === 'SESSION' ? w.session : w.candidate;
      const overlap = rangesOverlap(r, range(o));
      if (o.teacherId === c.teacherId) {
        if (overlap) {
          conflicts.push({ type: 'TEACHER_OVERLAP', candidateIndex: i, with: w });
        } else if (o.branchId !== c.branchId && taipeiDate(o.startsAt) === taipeiDate(c.startsAt)) {
          const buffer = input.bufferMinutes(c.branchId, o.branchId);
          if (violatesBuffer(r, range(o), buffer)) {
            conflicts.push({
              type: 'TRAVEL_BUFFER',
              candidateIndex: i,
              with: w,
              bufferMinutes: buffer,
            });
          }
        }
      }
      if (c.classroomId !== null && o.classroomId === c.classroomId && overlap) {
        conflicts.push({ type: 'CLASSROOM_OVERLAP', candidateIndex: i, with: w });
      }
    }

    const slots = input.availability.get(c.teacherId) ?? [];
    if (!isWithinAvailability(slots, r, c.branchId)) {
      conflicts.push({ type: 'OUTSIDE_AVAILABILITY', candidateIndex: i, with: null });
    }
  });

  for (const s of input.studentClashes ?? []) {
    conflicts.push({
      type: 'STUDENT_OVERLAP',
      candidateIndex: s.candidateIndex,
      with: { kind: 'SESSION', session: s.session },
      studentIds: s.studentIds,
    });
  }

  return conflicts.sort(
    (a, b) =>
      a.candidateIndex - b.candidateIndex ||
      CONFLICT_TYPES.indexOf(a.type) - CONFLICT_TYPES.indexOf(b.type),
  );
}
