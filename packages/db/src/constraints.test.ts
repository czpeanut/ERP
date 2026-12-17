/**
 * 資料庫層約束的整合測試（需要已套用 migration 的 PostgreSQL，連線字串取自 DATABASE_URL）。
 * 每個測試在交易中執行並在結束時 ROLLBACK，不會留下資料。
 */
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL 未設定：資料庫約束測試需要 PostgreSQL');

const client = new Client({ connectionString: url });
beforeAll(() => client.connect());
afterAll(() => client.end());

let n = 0;
const uid = (p: string) => `${p}-${process.pid}-${++n}`;

async function inTx(fn: () => Promise<void>) {
  await client.query('BEGIN');
  try {
    await fn();
  } finally {
    await client.query('ROLLBACK');
  }
}

async function q(sql: string, params: unknown[] = []) {
  return client.query(sql, params);
}

/** 執行應被資料庫拒絕的語句；失敗後回到 savepoint，交易可繼續使用。 */
async function expectRejected(sql: string, params: unknown[], pattern: RegExp) {
  await q('SAVEPOINT s');
  let error: Error | undefined;
  try {
    await q(sql, params);
  } catch (e) {
    error = e as Error;
  }
  await q('ROLLBACK TO SAVEPOINT s');
  expect(error, `應被拒絕：${sql}`).toBeDefined();
  expect(error!.message).toMatch(pattern);
}

async function insert(table: string, row: Record<string, unknown>): Promise<string> {
  const cols = Object.keys(row);
  const sql = `INSERT INTO "${table}" (${cols.map((c) => `"${c}"`).join(', ')})
    VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING "id"`;
  const res = await q(sql, Object.values(row));
  return res.rows[0].id as string;
}

/** 建立一組基本資料：分校、老師、課程、班級、教室、學生。 */
async function fixture() {
  const id = () => crypto.randomUUID();
  const branchId = await insert('branches', {
    id: id(),
    code: uid('B'),
    name: '測試分校',
    county: '臺北市',
    updatedAt: new Date(),
  });
  const branch2Id = await insert('branches', {
    id: id(),
    code: uid('B'),
    name: '測試分校2',
    county: '新北市',
    updatedAt: new Date(),
  });
  const teacherId = await insert('teachers', { id: id(), name: '測試老師', updatedAt: new Date() });
  const courseId = await insert('courses', {
    id: id(),
    code: uid('C'),
    name: '數學',
    subject: '數學',
    updatedAt: new Date(),
  });
  const classId = await insert('classes', {
    id: id(),
    branchId,
    courseId,
    code: uid('K'),
    name: '班',
    termStart: '2027-02-01',
    termEnd: '2027-05-01',
    totalSessions: 12,
    capacity: 20,
    updatedAt: new Date(),
  });
  const class2Id = await insert('classes', {
    id: id(),
    branchId: branch2Id,
    courseId,
    code: uid('K'),
    name: '班2',
    termStart: '2027-02-01',
    termEnd: '2027-05-01',
    totalSessions: 12,
    capacity: 20,
    updatedAt: new Date(),
  });
  const classroomId = await insert('classrooms', {
    id: id(),
    branchId,
    name: uid('R'),
    capacity: 20,
  });
  const studentId = await insert('students', {
    id: id(),
    code: uid('S'),
    name: '學生',
    updatedAt: new Date(),
  });
  return {
    id,
    branchId,
    branch2Id,
    teacherId,
    courseId,
    classId,
    class2Id,
    classroomId,
    studentId,
  };
}

const session = (f: Awaited<ReturnType<typeof fixture>>, over: Record<string, unknown>) => ({
  id: f.id(),
  classId: f.classId,
  branchId: f.branchId,
  seq: 1,
  teacherId: f.teacherId,
  startsAt: '2027-03-02T11:00:00Z',
  endsAt: '2027-03-02T13:00:00Z',
  updatedAt: new Date(),
  ...over,
});

const sessionSql = (row: Record<string, unknown>) => {
  const cols = Object.keys(row);
  return {
    sql: `INSERT INTO "sessions" (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})`,
    params: Object.values(row),
  };
};

describe('排課不衝突', () => {
  it('同一老師時段重疊被擋下，即使在不同分校', () =>
    inTx(async () => {
      const f = await fixture();
      await insert('sessions', session(f, {}));
      const s = sessionSql(
        session(f, {
          classId: f.class2Id,
          branchId: f.branch2Id,
          startsAt: '2027-03-02T12:00:00Z',
          endsAt: '2027-03-02T14:00:00Z',
        }),
      );
      await expectRejected(s.sql, s.params, /sessions_teacher_no_overlap/);
    }));

  it('剛好接續的時段可以排', () =>
    inTx(async () => {
      const f = await fixture();
      await insert('sessions', session(f, {}));
      await insert(
        'sessions',
        session(f, { seq: 2, startsAt: '2027-03-02T13:00:00Z', endsAt: '2027-03-02T14:00:00Z' }),
      );
    }));

  it('已取消的課不占用時段', () =>
    inTx(async () => {
      const f = await fixture();
      await insert('sessions', session(f, { status: 'CANCELLED' }));
      await insert('sessions', session(f, {}));
    }));

  it('同一教室時段重疊被擋下', () =>
    inTx(async () => {
      const f = await fixture();
      const other = await insert('teachers', {
        id: f.id(),
        name: '另一位老師',
        updatedAt: new Date(),
      });
      await insert('sessions', session(f, { classroomId: f.classroomId }));
      const s = sessionSql(session(f, { teacherId: other, classroomId: f.classroomId }));
      await expectRejected(s.sql, s.params, /sessions_classroom_no_overlap/);
    }));
});

describe('鐘點費率', () => {
  it('必須指定課程或班級其中之一', () =>
    inTx(async () => {
      const f = await fixture();
      await expectRejected(
        `INSERT INTO "teacher_rates" ("id","teacherId","hourlyRate","effectiveFrom") VALUES ($1,$2,600,'2027-01-01')`,
        [f.id(), f.teacherId],
        /teacher_rates_target_chk/,
      );
      await expectRejected(
        `INSERT INTO "teacher_rates" ("id","teacherId","courseId","classId","hourlyRate","effectiveFrom") VALUES ($1,$2,$3,$4,600,'2027-01-01')`,
        [f.id(), f.teacherId, f.courseId, f.classId],
        /teacher_rates_target_chk/,
      );
    }));

  it('同一老師同一課程的生效期間不可重疊，接續可以', () =>
    inTx(async () => {
      const f = await fixture();
      await insert('teacher_rates', {
        id: f.id(),
        teacherId: f.teacherId,
        courseId: f.courseId,
        hourlyRate: 600,
        effectiveFrom: '2027-01-01',
        effectiveTo: '2027-07-01',
      });
      await insert('teacher_rates', {
        id: f.id(),
        teacherId: f.teacherId,
        courseId: f.courseId,
        hourlyRate: 650,
        effectiveFrom: '2027-07-01',
      });
      await expectRejected(
        `INSERT INTO "teacher_rates" ("id","teacherId","courseId","hourlyRate","effectiveFrom") VALUES ($1,$2,$3,700,'2027-03-01')`,
        [f.id(), f.teacherId, f.courseId],
        /teacher_rates_course_no_overlap/,
      );
    }));
});

describe('分校角色', () => {
  it('HQ_ADMIN、TEAM_LEADER、VENDOR 不可指定分校，其他角色必須指定；不綁分校的角色不可重複', () =>
    inTx(async () => {
      const f = await fixture();
      const userId = await insert('users', {
        id: f.id(),
        email: `${uid('u')}@example.com`,
        name: 'u',
        updatedAt: new Date(),
      });
      const role = (branchId: string | null, r: string) =>
        [
          `INSERT INTO "user_branch_roles" ("id","userId","branchId","role") VALUES ($1,$2,$3,'${r}')`,
          [f.id(), userId, branchId],
        ] as [string, unknown[]];
      for (const r of ['HQ_ADMIN', 'TEAM_LEADER', 'VENDOR']) {
        await expectRejected(...role(f.branchId, r), /user_branch_roles_branch_scope_chk/);
      }
      for (const r of ['STAFF', 'REGION_MANAGER']) {
        await expectRejected(...role(null, r), /user_branch_roles_branch_scope_chk/);
      }
      await q(...role(null, 'TEAM_LEADER'));
      await q(...role(null, 'HQ_ADMIN'));
      await q(...role(f.branchId, 'REGION_MANAGER'));
      await expectRejected(...role(null, 'TEAM_LEADER'), /user_branch_roles_global_unique/);
    }));
});

describe('團隊', () => {
  it('每位老師最多一個主要團隊，可兼任其他團隊；同一區域、學制、學科只有一個團隊', () =>
    inTx(async () => {
      const f = await fixture();
      const regionId = await insert('regions', {
        id: f.id(),
        name: uid('區'),
        updatedAt: new Date(),
      });
      const team = (subject: string) =>
        insert('teams', {
          id: f.id(),
          regionId,
          schoolLevel: 'JUNIOR',
          subject,
          name: subject,
          updatedAt: new Date(),
        });
      const math = await team('數學');
      const english = await team('英文');
      const science = await team('自然');
      await expectRejected(
        `INSERT INTO "teams" ("id","regionId","schoolLevel","subject","name","updatedAt") VALUES ($1,$2,'JUNIOR','數學','重複',now())`,
        [f.id(), regionId],
        /teams_regionId_schoolLevel_subject_key/,
      );
      const member = (teamId: string, isPrimary: boolean) =>
        [
          `INSERT INTO "team_members" ("id","teamId","teacherId","isPrimary") VALUES ($1,$2,$3,$4)`,
          [f.id(), teamId, f.teacherId, isPrimary],
        ] as [string, unknown[]];
      await q(...member(math, true));
      await q(...member(english, false));
      await expectRejected(...member(science, true), /team_members_one_primary/);
    }));
});

describe('課表版本', () => {
  it('年級 1–3；不營業時段的星期與時刻；班級與版本必須同一分校', () =>
    inTx(async () => {
      const f = await fixture();
      await expectRejected(
        `UPDATE "classes" SET "grade" = 4 WHERE "id" = $1`,
        [f.classId],
        /classes_grade_chk/,
      );
      await expectRejected(
        `INSERT INTO "branch_closed_slots" ("id","branchId","weekday","startMinute","endMinute") VALUES ($1,$2,7,0,60)`,
        [f.id(), f.branchId],
        /branch_closed_slots_weekday_chk/,
      );
      await expectRejected(
        `INSERT INTO "branch_closed_slots" ("id","branchId","weekday","startMinute","endMinute") VALUES ($1,$2,1,600,600)`,
        [f.id(), f.branchId],
        /branch_closed_slots_minutes_chk/,
      );
      const planId = await insert('schedule_plans', {
        id: f.id(),
        branchId: f.branchId,
        term: uid('T'),
        name: '版本',
        updatedAt: new Date(),
      });
      await expectRejected(
        `UPDATE "classes" SET "planId" = $1 WHERE "id" = $2`,
        [planId, f.class2Id],
        /ERP_PLAN_LOCKED: 班級與課表版本必須屬於同一間分校/,
      );
      await q(`UPDATE "classes" SET "planId" = $1 WHERE "id" = $2`, [planId, f.classId]);
    }));

  it('送出校稿後，班級的排課欄位與排課規則鎖定；狀態變更不受影響', () =>
    inTx(async () => {
      const f = await fixture();
      const planId = await insert('schedule_plans', {
        id: f.id(),
        branchId: f.branchId,
        term: uid('T'),
        name: '版本',
        updatedAt: new Date(),
      });
      await q(`UPDATE "classes" SET "planId" = $1 WHERE "id" = $2`, [planId, f.classId]);
      const ruleId = await insert('class_schedules', {
        id: f.id(),
        classId: f.classId,
        weekday: 3,
        startMinute: 1140,
        endMinute: 1260,
        teacherId: f.teacherId,
        effectiveFrom: '2027-02-01',
      });
      await q(`UPDATE "schedule_plans" SET "status" = 'BRANCH_REVIEW' WHERE "id" = $1`, [planId]);

      await expectRejected(
        `UPDATE "classes" SET "name" = '改名' WHERE "id" = $1`,
        [f.classId],
        /ERP_PLAN_LOCKED/,
      );
      await expectRejected(`DELETE FROM "classes" WHERE "id" = $1`, [f.classId], /ERP_PLAN_LOCKED/);
      await expectRejected(
        `UPDATE "class_schedules" SET "startMinute" = 1080 WHERE "id" = $1`,
        [ruleId],
        /ERP_PLAN_LOCKED/,
      );
      await expectRejected(
        `DELETE FROM "class_schedules" WHERE "id" = $1`,
        [ruleId],
        /ERP_PLAN_LOCKED/,
      );
      await expectRejected(
        `INSERT INTO "class_schedules" ("id","classId","weekday","startMinute","endMinute","teacherId","effectiveFrom") VALUES ($1,$2,4,600,700,$3,'2027-02-01')`,
        [f.id(), f.classId, f.teacherId],
        /ERP_PLAN_LOCKED/,
      );
      await q(`UPDATE "classes" SET "status" = 'OPEN' WHERE "id" = $1`, [f.classId]);

      // 退回排課中後可以修改
      await q(`UPDATE "schedule_plans" SET "status" = 'DRAFTING' WHERE "id" = $1`, [planId]);
      await q(`UPDATE "class_schedules" SET "startMinute" = 1080 WHERE "id" = $1`, [ruleId]);
    }));
});

describe('帳務只新增不修改', () => {
  async function invoiceWithPayment(f: Awaited<ReturnType<typeof fixture>>) {
    const invoiceId = await insert('invoices', {
      id: f.id(),
      branchId: f.branchId,
      studentId: f.studentId,
      number: uid('INV'),
      dueDate: '2027-03-01',
      totalAmount: 12000,
      createdById: 'tester',
    });
    const lineId = await insert('invoice_lines', {
      id: f.id(),
      invoiceId,
      kind: 'TUITION',
      description: '學費',
      amount: 12000,
    });
    const paymentId = await insert('payments', {
      id: f.id(),
      branchId: f.branchId,
      studentId: f.studentId,
      method: 'CASH',
      amount: 12000,
      businessDate: '2027-02-20',
      receivedById: 'tester',
    });
    return { invoiceId, lineId, paymentId };
  }

  it('帳單明細與收款不可修改或刪除', () =>
    inTx(async () => {
      const f = await fixture();
      const { lineId, paymentId } = await invoiceWithPayment(f);
      await expectRejected(
        `UPDATE "invoice_lines" SET "amount" = 1 WHERE "id" = $1`,
        [lineId],
        /不可 UPDATE/,
      );
      await expectRejected(`DELETE FROM "invoice_lines" WHERE "id" = $1`, [lineId], /不可 DELETE/);
      await expectRejected(
        `UPDATE "payments" SET "amount" = 1 WHERE "id" = $1`,
        [paymentId],
        /不可 UPDATE/,
      );
      await expectRejected(`DELETE FROM "payments" WHERE "id" = $1`, [paymentId], /不可 DELETE/);
    }));

  it('收據只能作廢一次', () =>
    inTx(async () => {
      const f = await fixture();
      const { paymentId } = await invoiceWithPayment(f);
      const receiptId = await insert('receipts', {
        id: f.id(),
        branchId: f.branchId,
        paymentId,
        year: 2027,
        seq: 1,
        number: uid('R'),
      });
      await expectRejected(
        `UPDATE "receipts" SET "number" = 'X' WHERE "id" = $1`,
        [receiptId],
        /只能作廢/,
      );
      await q(`UPDATE "receipts" SET "voidedAt" = now(), "voidReason" = '開錯' WHERE "id" = $1`, [
        receiptId,
      ]);
      await expectRejected(
        `UPDATE "receipts" SET "voidReason" = '改理由' WHERE "id" = $1`,
        [receiptId],
        /只能作廢/,
      );
      await expectRejected(`DELETE FROM "receipts" WHERE "id" = $1`, [receiptId], /不可 DELETE/);
    }));

  it('同一筆收款最多一張有效收據，作廢後可補開', () =>
    inTx(async () => {
      const f = await fixture();
      const { paymentId } = await invoiceWithPayment(f);
      const receipt = (seq: number) => ({
        id: f.id(),
        branchId: f.branchId,
        paymentId,
        year: 2027,
        seq,
        number: uid('R'),
      });
      const firstId = await insert('receipts', receipt(1));
      const second = receipt(2);
      await expectRejected(
        `INSERT INTO "receipts" ("id", "branchId", "paymentId", "year", "seq", "number")
         VALUES ($1, $2, $3, $4, $5, $6)`,
        Object.values(second),
        /receipts_one_active_per_payment/,
      );
      await q(
        `UPDATE "receipts" SET "voidedAt" = now(), "voidReason" = '列印錯誤' WHERE "id" = $1`,
        [firstId],
      );
      await insert('receipts', second);
    }));

  it('日結後該營業日不可再新增收款', () =>
    inTx(async () => {
      const f = await fixture();
      await insert('daily_closes', {
        id: f.id(),
        branchId: f.branchId,
        businessDate: '2027-02-21',
        closedById: 'tester',
        totals: '{}',
      });
      await expectRejected(
        `INSERT INTO "payments" ("id","branchId","method","amount","businessDate","receivedById") VALUES ($1,$2,'CASH',100,'2027-02-21','tester')`,
        [f.id(), f.branchId],
        /已日結/,
      );
      // 另一個分校同一天不受影響
      await insert('payments', {
        id: f.id(),
        branchId: f.branch2Id,
        method: 'CASH',
        amount: 100,
        businessDate: '2027-02-21',
        receivedById: 'tester',
      });
    }));
});

describe('收費方案', () => {
  const plan = (f: Awaited<ReturnType<typeof fixture>>, isDefault: boolean) =>
    insert('fee_plans', { id: f.id(), classId: f.classId, name: uid('方案'), isDefault });

  it('每班最多一個預設方案，非預設方案不限', () =>
    inTx(async () => {
      const f = await fixture();
      const defaultId = await plan(f, true);
      await plan(f, false);
      await plan(f, false);
      await expectRejected(
        `INSERT INTO "fee_plans" ("id", "classId", "name", "isDefault") VALUES ($1, $2, '第二個預設', true)`,
        [f.id(), f.classId],
        /fee_plans_one_default_per_class/,
      );
      // 其他班級各自可以有一個預設
      await insert('fee_plans', { id: f.id(), classId: f.class2Id, name: '預設', isDefault: true });
      // 先取消原預設，再設新的預設可以
      await q(`UPDATE "fee_plans" SET "isDefault" = false WHERE "id" = $1`, [defaultId]);
      await plan(f, true);
    }));

  it('已被帳單使用的方案不可刪除', () =>
    inTx(async () => {
      const f = await fixture();
      const usedId = await plan(f, true);
      const unusedId = await plan(f, false);
      await insert('invoices', {
        id: f.id(),
        branchId: f.branchId,
        studentId: f.studentId,
        feePlanId: usedId,
        number: uid('INV'),
        dueDate: '2027-03-01',
        totalAmount: 12000,
        createdById: 'tester',
      });
      await expectRejected(
        `DELETE FROM "fee_plans" WHERE "id" = $1`,
        [usedId],
        /invoices_feePlanId_fkey/,
      );
      await q(`DELETE FROM "fee_plans" WHERE "id" = $1`, [unusedId]);
    }));
});
