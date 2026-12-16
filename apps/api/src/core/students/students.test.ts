/**
 * 學生與家長管理的端對端測試。
 * 測試資料使用隨機代碼建立，測試結束時刪除。
 */
import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '@erp/db';
import { toTaipeiDateString } from '@erp/shared';
import { AppModule } from '../../app.module';
import { DEV_USER_HEADER } from '../../common/auth/authentication.service';

process.env.DEV_AUTH = 'true';

const prisma = createPrismaClient();
const tag = `s${Date.now()}`;
/** 測試用的唯一電話，避免與其他資料重複。 */
const phone = (n: number) => `09${String(Date.now()).slice(-6)}${n}`.slice(0, 10);
let app: INestApplication;
const ids = {} as Record<'tpe' | 'ntp' | 'tpeStaff' | 'ntpStaff' | 'teacher', string>;
const created = { students: [] as string[], guardians: [] as string[] };

const as = (userId: string, branchId?: string) => {
  const h: Record<string, string> = { [DEV_USER_HEADER]: userId };
  if (branchId) h['x-branch-id'] = branchId;
  return h;
};
const http = () => request(app.getHttpServer());
const tpe = () => as(ids.tpeStaff, ids.tpe);
const ntp = () => as(ids.ntpStaff, ids.ntp);

beforeAll(async () => {
  const branch = (code: string) =>
    prisma.branch.create({ data: { code: `${tag}-${code}`, name: code, county: '臺北市' } });
  const user = (name: string) =>
    prisma.user.create({ data: { email: `${tag}-${name}@example.com`, name } });
  ids.tpe = (await branch('TPE')).id;
  ids.ntp = (await branch('NTP')).id;
  ids.tpeStaff = (await user('tpe-staff')).id;
  ids.ntpStaff = (await user('ntp-staff')).id;
  ids.teacher = (await user('teacher')).id;
  await prisma.userBranchRole.createMany({
    data: [
      { userId: ids.tpeStaff, branchId: ids.tpe, role: 'STAFF' },
      { userId: ids.ntpStaff, branchId: ids.ntp, role: 'STAFF' },
      { userId: ids.teacher, branchId: ids.tpe, role: 'TEACHER' },
    ],
  });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app?.close();
  const branchIds = [ids.tpe, ids.ntp];
  const students = await prisma.student.findMany({
    where: { OR: [{ id: { in: created.students } }, { name: { startsWith: tag } }] },
    select: { id: true, guardians: { select: { guardianId: true } } },
  });
  const studentIds = students.map((s) => s.id);
  const guardianIds = [
    ...created.guardians,
    ...students.flatMap((s) => s.guardians.map((g) => g.guardianId)),
  ];
  await prisma.enrollment.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.class.deleteMany({ where: { branchId: { in: branchIds } } });
  await prisma.course.deleteMany({ where: { code: { startsWith: tag } } });
  await prisma.studentGuardian.deleteMany({ where: { studentId: { in: studentIds } } });
  await prisma.student.deleteMany({ where: { id: { in: studentIds } } });
  await prisma.guardian.deleteMany({ where: { id: { in: guardianIds } } });
  const userIds = [ids.tpeStaff, ids.ntpStaff, ids.teacher];
  await prisma.auditLog.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.userBranchRole.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.branch.deleteMany({ where: { id: { in: branchIds } } });
  await prisma.$disconnect();
});

describe('學生建檔', () => {
  const momPhone = phone(1);
  let studentId: string;
  let momId: string;

  it('自動產生學號（S + 西元年 + 5 位流水號），並一併新增家長', async () => {
    const res = await http()
      .post('/students')
      .set(tpe())
      .send({
        name: `${tag}小明`,
        birthDate: '2014-05-01',
        guardians: [{ name: `${tag}媽媽`, phone: momPhone, relation: '母' }],
      })
      .expect(201);
    studentId = res.body.id;
    created.students.push(studentId);
    const year = toTaipeiDateString(new Date()).slice(0, 4);
    expect(res.body.code).toMatch(new RegExp(`^S${year}\\d{5}$`));
    expect(res.body.birthDate).toBe('2014-05-01');

    const detail = await http().get(`/students/${studentId}`).set(tpe()).expect(200);
    expect(detail.body.guardians).toHaveLength(1);
    expect(detail.body.guardians[0]).toMatchObject({ relation: '母', isPrimary: true });
    momId = detail.body.guardians[0].guardianId;
  });

  it('學號連續遞增', async () => {
    const a = await http()
      .post('/students')
      .set(tpe())
      .send({ name: `${tag}甲` })
      .expect(201);
    const b = await http()
      .post('/students')
      .set(tpe())
      .send({ name: `${tag}乙` })
      .expect(201);
    created.students.push(a.body.id, b.body.id);
    expect(Number(b.body.code.slice(5))).toBe(Number(a.body.code.slice(5)) + 1);
  });

  it('同時建立不會取到重複學號', async () => {
    const results = await Promise.all(
      [1, 2, 3, 4, 5].map((i) =>
        http()
          .post('/students')
          .set(tpe())
          .send({ name: `${tag}並行${i}` }),
      ),
    );
    expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    created.students.push(...results.map((r) => r.body.id));
    expect(new Set(results.map((r) => r.body.code)).size).toBe(5);
  });

  it('可帶入舊學號（資料轉移）', async () => {
    const res = await http()
      .post('/students')
      .set(tpe())
      .send({ code: `${tag}-OLD1`, name: `${tag}舊生` })
      .expect(201);
    created.students.push(res.body.id);
    expect(res.body.code).toBe(`${tag}-OLD1`);
  });

  it('姓名＋家長電話相同 → 409 DUPLICATE，列出可能重複的學生；確認後可建立', async () => {
    const body = {
      name: `${tag}小明`,
      // 格式不同但數字相同的電話也視為相同
      guardians: [
        { name: '另一位', phone: `${momPhone.slice(0, 4)}-${momPhone.slice(4)}`, relation: '父' },
      ],
    };
    const res = await http().post('/students').set(ntp()).send(body).expect(409);
    expect(res.body.code).toBe('DUPLICATE');
    expect(res.body.details.candidates).toEqual([
      expect.objectContaining({ id: studentId, name: `${tag}小明` }),
    ]);

    const check = await http()
      .get(`/students/duplicates?name=${encodeURIComponent(`${tag}小明`)}&phone=${momPhone}`)
      .set(ntp())
      .expect(200);
    expect(check.body.map((c: { id: string }) => c.id)).toEqual([studentId]);

    const ok = await http()
      .post('/students')
      .set(ntp())
      .send({ ...body, allowDuplicate: true })
      .expect(201);
    created.students.push(ok.body.id);
  });

  it('指定既有家長時也檢查重複（兄弟姊妹不同名則不算）', async () => {
    const sibling = await http()
      .post('/students')
      .set(tpe())
      .send({ name: `${tag}小華`, guardians: [{ guardianId: momId, relation: '母' }] })
      .expect(201);
    created.students.push(sibling.body.id);
    await http()
      .post('/students')
      .set(tpe())
      .send({ name: `${tag}小明`, guardians: [{ guardianId: momId, relation: '母' }] })
      .expect(409);

    const mom = await http().get(`/guardians/${momId}`).set(tpe()).expect(200);
    expect(mom.body.students.map((s: { name: string }) => s.name).sort()).toEqual([
      `${tag}小明`,
      `${tag}小華`,
    ]);
  });

  it('驗證：主要聯絡人只能一位、新家長需要姓名與電話', async () => {
    await http()
      .post('/students')
      .set(tpe())
      .send({
        name: `${tag}X`,
        guardians: [
          { name: 'a', phone: phone(5), relation: '父', isPrimary: true },
          { name: 'b', phone: phone(6), relation: '母', isPrimary: true },
        ],
      })
      .expect(422);
    await http()
      .post('/students')
      .set(tpe())
      .send({ name: `${tag}X`, guardians: [{ relation: '父' }] })
      .expect(400);
  });

  it('寫入稽核日誌', async () => {
    const log = await prisma.auditLog.findFirst({
      where: { entity: 'students', entityId: studentId, action: 'create' },
    });
    expect(log).toMatchObject({ userId: ids.tpeStaff, branchId: ids.tpe });
  });
});

describe('搜尋與權限', () => {
  let studentId: string;
  const dadPhone = phone(7);

  beforeAll(async () => {
    const res = await http()
      .post('/students')
      .set(tpe())
      .send({
        name: `${tag}搜尋生`,
        guardians: [{ name: `${tag}爸爸`, phone: dadPhone, relation: '父' }],
      })
      .expect(201);
    studentId = res.body.id;
    created.students.push(studentId);
  });

  it('依姓名、學號、家長電話搜尋', async () => {
    const byName = await http()
      .get(`/students?q=${encodeURIComponent(`${tag}搜尋`)}`)
      .set(tpe())
      .expect(200);
    expect(byName.body.items.map((s: { id: string }) => s.id)).toEqual([studentId]);

    const code = byName.body.items[0].code;
    const byCode = await http().get(`/students?q=${code}`).set(tpe()).expect(200);
    expect(byCode.body.items.map((s: { id: string }) => s.id)).toContain(studentId);

    const dashed = `${dadPhone.slice(0, 4)}-${dadPhone.slice(4, 7)}-${dadPhone.slice(7)}`;
    const byPhone = await http().get(`/students?phone=${dashed}`).set(tpe()).expect(200);
    expect(byPhone.body.items.map((s: { id: string }) => s.id)).toEqual([studentId]);

    const guardians = await http().get(`/guardians?phone=${dadPhone}`).set(tpe()).expect(200);
    expect(guardians.body.items.map((g: { name: string }) => g.name)).toEqual([`${tag}爸爸`]);
  });

  it('其他分校的行政也查得到學生基本資料', async () => {
    const res = await http().get(`/students/${studentId}`).set(ntp()).expect(200);
    expect(res.body.name).toBe(`${tag}搜尋生`);
  });

  it('報名紀錄只看得到自己分校的', async () => {
    const course = await prisma.course.create({
      data: { code: `${tag}-C`, name: 'c', subject: 's' },
    });
    const klass = (branchId: string, code: string) =>
      prisma.class.create({
        data: {
          branchId,
          courseId: course.id,
          code,
          name: code,
          termStart: new Date('2027-02-01'),
          termEnd: new Date('2027-05-01'),
          totalSessions: 10,
          capacity: 10,
        },
      });
    const tpeClass = await klass(ids.tpe, 'TPE-A');
    const ntpClass = await klass(ids.ntp, 'NTP-A');
    await prisma.enrollment.createMany({
      data: [
        { studentId, classId: tpeClass.id, branchId: ids.tpe },
        { studentId, classId: ntpClass.id, branchId: ids.ntp },
      ],
    });

    const t = await http().get(`/students/${studentId}`).set(tpe()).expect(200);
    expect(t.body.enrollments.map((e: { classCode: string }) => e.classCode)).toEqual(['TPE-A']);
    const n = await http().get(`/students/${studentId}`).set(ntp()).expect(200);
    expect(n.body.enrollments.map((e: { classCode: string }) => e.classCode)).toEqual(['NTP-A']);

    const active = await http()
      .get(`/students?enrollmentStatus=ACTIVE&q=${encodeURIComponent(tag)}`)
      .set(tpe())
      .expect(200);
    expect(active.body.items.map((s: { id: string }) => s.id)).toEqual([studentId]);
  });

  it('老師不能使用學生管理 API', async () => {
    await http().get('/students').set(as(ids.teacher, ids.tpe)).expect(403);
  });
});

describe('修改學生與家長關係', () => {
  let studentId: string;
  let momId: string;
  let dadId: string;

  beforeAll(async () => {
    const res = await http()
      .post('/students')
      .set(tpe())
      .send({
        name: `${tag}關係生`,
        guardians: [{ name: `${tag}媽`, phone: phone(8), relation: '母' }],
      })
      .expect(201);
    studentId = res.body.id;
    created.students.push(studentId);
    const detail = await http().get(`/students/${studentId}`).set(tpe()).expect(200);
    momId = detail.body.guardians[0].guardianId;
    const dad = await http()
      .post('/guardians')
      .set(tpe())
      .send({ name: `${tag}爸`, phone: phone(9) })
      .expect(201);
    dadId = dad.body.id;
    created.guardians.push(dadId);
  });

  it('新增家長並設為主要聯絡人，原主要聯絡人自動取消', async () => {
    await http()
      .put(`/students/${studentId}/guardians/${dadId}`)
      .set(tpe())
      .send({ relation: '父', isPrimary: true })
      .expect(204);
    const res = await http().get(`/students/${studentId}`).set(tpe()).expect(200);
    const byId = Object.fromEntries(
      res.body.guardians.map((g: { guardianId: string; isPrimary: boolean }) => [
        g.guardianId,
        g.isPrimary,
      ]),
    );
    expect(byId).toEqual({ [dadId]: true, [momId]: false });
  });

  it('移除家長關係', async () => {
    await http().delete(`/students/${studentId}/guardians/${momId}`).set(tpe()).expect(204);
    await http().delete(`/students/${studentId}/guardians/${momId}`).set(tpe()).expect(404);
    const res = await http().get(`/students/${studentId}`).set(tpe()).expect(200);
    expect(res.body.guardians.map((g: { guardianId: string }) => g.guardianId)).toEqual([dadId]);
  });

  it('修改學生與家長資料', async () => {
    await http()
      .patch(`/students/${studentId}`)
      .set(tpe())
      .send({ grade: '國二', birthDate: null })
      .expect(200);
    await http()
      .patch(`/guardians/${dadId}`)
      .set(tpe())
      .send({ email: 'dad@example.com' })
      .expect(200);
    await http().patch(`/students/${studentId}`).set(tpe()).send({ code: '' }).expect(400);
  });

  it('停用學生後預設不列出', async () => {
    await http().delete(`/students/${studentId}`).set(tpe()).expect(200);
    const res = await http()
      .get(`/students?q=${encodeURIComponent(`${tag}關係生`)}`)
      .set(tpe())
      .expect(200);
    expect(res.body.total).toBe(0);
    const all = await http()
      .get(`/students?active=false&q=${encodeURIComponent(`${tag}關係生`)}`)
      .set(tpe())
      .expect(200);
    expect(all.body.total).toBe(1);
  });
});

describe('審查修正', () => {
  it('電話搜尋沒有數字 → 400（不會變成比對全部）', async () => {
    await http().get('/students?phone=---').set(tpe()).expect(400);
    await http().get('/guardians?phone=%20-%20').set(tpe()).expect(400);
    await http().get('/students?phone=09-1').set(tpe()).expect(200);
  });

  it('同時設定不同家長為主要聯絡人，最後只有一位', async () => {
    const student = await http()
      .post('/students')
      .set(tpe())
      .send({ name: `${tag}並行主要` })
      .expect(201);
    created.students.push(student.body.id);
    const guardianIds = await Promise.all(
      [1, 2, 3, 4].map(async (i) => {
        const g = await http()
          .post('/guardians')
          .set(tpe())
          .send({ name: `${tag}並行家長${i}`, phone: phone(i) })
          .expect(201);
        created.guardians.push(g.body.id);
        return g.body.id as string;
      }),
    );
    const results = await Promise.all(
      guardianIds.map((g) =>
        http()
          .put(`/students/${student.body.id}/guardians/${g}`)
          .set(tpe())
          .send({ relation: '其他', isPrimary: true }),
      ),
    );
    expect(results.map((r) => r.status)).toEqual([204, 204, 204, 204]);
    const primaries = await prisma.studentGuardian.count({
      where: { studentId: student.body.id, isPrimary: true },
    });
    expect(primaries).toBe(1);
  });
});
