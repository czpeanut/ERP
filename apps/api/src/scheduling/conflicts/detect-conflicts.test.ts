/**
 * 衝突判斷的單元測試，涵蓋 DEVELOPMENT_PLAN §8 的排課情境。
 * 時間都是台北時間（UTC+8）。
 */
import { describe, expect, it } from 'vitest';
import { type AvailabilitySlot } from '../availability/expand-availability';
import {
  type CandidateSlot,
  type DetectInput,
  type ExistingSession,
  detectConflicts,
  findStudentClashes,
} from './detect-conflicts';

const tpe = (hhmm: string, date = '2027-03-02') => new Date(`${date}T${hhmm}:00+08:00`);

const slot = (over: Partial<CandidateSlot> = {}): CandidateSlot => ({
  branchId: 'TPE',
  classId: 'class-new',
  teacherId: 'wang',
  classroomId: 'A101',
  startsAt: tpe('19:00'),
  endsAt: tpe('21:00'),
  ...over,
});
const session = (id: string, over: Partial<CandidateSlot> = {}): ExistingSession => ({
  id,
  ...slot({ classId: `class-${id}`, ...over }),
});

/** 王老師、李老師整天任何分校都可以上課。 */
const allDay: AvailabilitySlot[] = [
  { startsAt: tpe('00:00'), endsAt: tpe('00:00', '2027-03-04'), branchId: null },
];

const run = (over: Partial<DetectInput>) =>
  detectConflicts({
    candidates: [slot()],
    existing: [],
    availability: new Map([
      ['wang', allDay],
      ['lee', allDay],
    ]),
    bufferMinutes: () => 30,
    ...over,
  }).map((c) => ({
    type: c.type,
    i: c.candidateIndex,
    with: c.with?.kind === 'SESSION' ? c.with.session.id : (c.with?.candidateIndex ?? null),
  }));

describe('detectConflicts', () => {
  it('沒有衝突', () => {
    expect(run({})).toEqual([]);
  });

  it('老師同時段兩班 → 擋下', () => {
    expect(
      run({ existing: [session('s1', { classroomId: 'B202', startsAt: tpe('20:00') })] }),
    ).toEqual([{ type: 'TEACHER_OVERLAP', i: 0, with: 's1' }]);
  });

  it('老師在其他分校同時段有課 → 擋下（跨分校）', () => {
    expect(run({ existing: [session('s1', { branchId: 'NTP', classroomId: '201' })] })).toEqual([
      { type: 'TEACHER_OVERLAP', i: 0, with: 's1' },
    ]);
  });

  it('教室同時段兩班 → 擋下', () => {
    expect(run({ existing: [session('s1', { teacherId: 'lee' })] })).toEqual([
      { type: 'CLASSROOM_OVERLAP', i: 0, with: 's1' },
    ]);
  });

  it('半開區間：前一堂 19:00 結束、下一堂 19:00 開始不算重疊', () => {
    expect(
      run({ existing: [session('s1', { startsAt: tpe('17:00'), endsAt: tpe('19:00') })] }),
    ).toEqual([]);
  });

  it('課程跨越老師可授課時段邊界 → 擋下', () => {
    const evening: AvailabilitySlot[] = [
      { startsAt: tpe('18:00'), endsAt: tpe('20:00'), branchId: null },
    ];
    expect(run({ availability: new Map([['wang', evening]]) })).toEqual([
      { type: 'OUTSIDE_AVAILABILITY', i: 0, with: null },
    ]);
  });

  it('只適用其他分校的可授課時段不算數', () => {
    const ntpOnly: AvailabilitySlot[] = [
      { startsAt: tpe('18:00'), endsAt: tpe('22:00'), branchId: 'NTP' },
    ];
    expect(run({ availability: new Map([['wang', ntpOnly]]) })).toEqual([
      { type: 'OUTSIDE_AVAILABILITY', i: 0, with: null },
    ]);
  });

  it('老師請假 → 代課老師也衝堂 → 擋下', () => {
    // 代課：候選課堂的老師換成李老師，原課堂 s0 以 excludeSessionIds 排除（這裡不放進 existing）
    expect(
      run({
        candidates: [slot({ teacherId: 'lee' })],
        existing: [session('lee-own', { teacherId: 'lee', classroomId: 'C303' })],
      }),
    ).toEqual([{ type: 'TEACHER_OVERLAP', i: 0, with: 'lee-own' }]);
  });

  describe('跨分校交通緩衝', () => {
    const ntp = (start: string, end: string, date?: string) =>
      session('ntp', {
        branchId: 'NTP',
        classroomId: '201',
        startsAt: tpe(start, date),
        endsAt: tpe(end, date),
      });

    it('A 分校下課後，未滿緩衝時間就排 B 分校的課 → 擋下', () => {
      const conflicts = detectConflicts({
        candidates: [slot()],
        existing: [ntp('16:30', '18:40')],
        availability: new Map([['wang', allDay]]),
        bufferMinutes: () => 30,
      });
      expect(conflicts).toEqual([
        expect.objectContaining({ type: 'TRAVEL_BUFFER', candidateIndex: 0, bufferMinutes: 30 }),
      ]);
    });

    it('剛好間隔緩衝分鐘數 → 可以', () => {
      expect(run({ existing: [ntp('16:30', '18:30')] })).toEqual([]);
    });

    it('候選課堂在前、B 分校的課在後也要檢查', () => {
      expect(run({ existing: [ntp('21:10', '22:00')] })).toEqual([
        { type: 'TRAVEL_BUFFER', i: 0, with: 'ntp' },
      ]);
    });

    it('同一分校的課不需要緩衝', () => {
      expect(
        run({
          existing: [
            session('same', { classroomId: 'B202', startsAt: tpe('17:00'), endsAt: tpe('18:50') }),
          ],
        }),
      ).toEqual([]);
    });

    it('不同天不檢查（台北日期）', () => {
      // 前一天 23:00–23:59 在板橋，隔天 00:10 在台北
      const midnight = slot({
        startsAt: tpe('00:10', '2027-03-03'),
        endsAt: tpe('01:00', '2027-03-03'),
      });
      expect(
        run({
          candidates: [midnight],
          existing: [ntp('23:00', '23:59')],
        }),
      ).toEqual([]);
    });

    it('用兩個分校中較長的緩衝', () => {
      const conflicts = detectConflicts({
        candidates: [slot()],
        existing: [ntp('16:30', '18:20')],
        availability: new Map([['wang', allDay]]),
        bufferMinutes: (a, b) => Math.max(a === 'NTP' || b === 'NTP' ? 45 : 30, 30),
      });
      expect(conflicts[0]?.bufferMinutes).toBe(45);
    });

    it('已重疊的課不重複回報緩衝', () => {
      expect(run({ existing: [ntp('18:00', '19:30')] })).toEqual([
        { type: 'TEACHER_OVERLAP', i: 0, with: 'ntp' },
      ]);
    });
  });

  it('同一批候選課堂彼此重疊也要回報', () => {
    expect(
      run({
        candidates: [
          slot(),
          slot({ classId: 'other', startsAt: tpe('20:00'), endsAt: tpe('22:00') }),
        ],
      }),
    ).toEqual([
      { type: 'TEACHER_OVERLAP', i: 0, with: 1 },
      { type: 'CLASSROOM_OVERLAP', i: 0, with: 1 },
      { type: 'TEACHER_OVERLAP', i: 1, with: 0 },
      { type: 'CLASSROOM_OVERLAP', i: 1, with: 0 },
    ]);
  });

  it('回傳所有衝突，而不是只回第一個', () => {
    const result = run({
      candidates: [
        slot(),
        slot({ startsAt: tpe('19:00', '2027-03-09'), endsAt: tpe('21:00', '2027-03-09') }),
      ],
      existing: [session('s1'), session('s2', { teacherId: 'lee', classroomId: 'A101' })],
    });
    expect(result).toEqual([
      { type: 'TEACHER_OVERLAP', i: 0, with: 's1' },
      { type: 'CLASSROOM_OVERLAP', i: 0, with: 's1' },
      { type: 'CLASSROOM_OVERLAP', i: 0, with: 's2' },
      // 第二堂在 3/9，超出 allDay 的範圍
      { type: 'OUTSIDE_AVAILABILITY', i: 1, with: null },
    ]);
  });
});

describe('findStudentClashes', () => {
  const other = {
    ...session('o1', { classId: 'other', teacherId: 'lee', classroomId: 'B202' }),
    seq: 3,
  };
  const base = {
    candidates: [slot()],
    rosterByClass: new Map([
      [
        'class-new',
        [
          { studentId: 'amy', startSessionSeq: 1 },
          { studentId: 'ben', startSessionSeq: 6 },
        ],
      ],
    ]),
    otherEnrollments: [
      { studentId: 'amy', classId: 'other', startSessionSeq: 1 },
      { studentId: 'ben', classId: 'other', startSessionSeq: 1 },
    ],
    otherSessions: [other],
  };

  it('學生在其他班級同時段有課', () => {
    expect(findStudentClashes(base)).toEqual([
      { candidateIndex: 0, studentIds: ['amy', 'ben'], session: other },
    ]);
  });

  it('候選課堂有堂次時，還沒開始上的插班生不算', () => {
    expect(findStudentClashes({ ...base, candidates: [slot({ seq: 2 })] })).toEqual([
      { candidateIndex: 0, studentIds: ['amy'], session: other },
    ]);
  });

  it('其他班級還沒開始上的堂次不算', () => {
    const enrollments = [{ studentId: 'amy', classId: 'other', startSessionSeq: 4 }];
    expect(findStudentClashes({ ...base, otherEnrollments: enrollments })).toEqual([]);
  });

  it('沒有重疊、或是同一個班級的課堂不算', () => {
    const later = { ...other, startsAt: tpe('21:00'), endsAt: tpe('22:00') };
    expect(findStudentClashes({ ...base, otherSessions: [later] })).toEqual([]);
    const same = { ...other, classId: 'class-new' };
    expect(findStudentClashes({ ...base, otherSessions: [same] })).toEqual([]);
  });

  it('detectConflicts 回報 STUDENT_OVERLAP 並帶學生 ID', () => {
    const conflicts = detectConflicts({
      candidates: [slot()],
      existing: [],
      availability: new Map([['wang', allDay]]),
      bufferMinutes: () => 30,
      studentClashes: findStudentClashes(base),
    });
    expect(conflicts).toEqual([
      expect.objectContaining({ type: 'STUDENT_OVERLAP', studentIds: ['amy', 'ben'] }),
    ]);
  });
});
