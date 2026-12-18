/**
 * 書務的端對端測試（連線到 DATABASE_URL 的資料庫）。
 * 流程：總部建廠商 → 團隊設定書單 → 分校／講師叫書 → 廠商確認、送達 → 分校發書 → 入庫結清 → 統計與匯出。
 */
import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '@erp/db';
import { AppModule } from '../app.module';
import { DEV_USER_HEADER } from '../common/auth/authentication.service';
import { JobsService } from '../common/notifications/jobs.service';
import { BookListReminderJob } from './book-list-reminder.job';

process.env.DEV_AUTH = 'true';

const prisma = createPrismaClient();
const tag = `bk${Date.now()}`;
let app: INestApplication;
const ids = {} as Record<
  | 'branch'
  | 'otherBranch'
  | 'hq'
  | 'staff'
  | 'leader'
  | 'teacherUser'
  | 'teacher'
  | 'vendorUser'
  | 'otherVendorUser'
  | 'region'
  | 'team'
  | 'vendor'
  | 'vendor2'
  | 'bookG1'
  | 'bookG2'
  | 'bookOther'
  | 'order'
  | 'teacherOrder',
  string
>;

const as = (userId: string, extra: Record<string, string> = {}) => ({
  [DEV_USER_HEADER]: userId,
  ...extra,
});
const branch = (userId: string) => as(userId, { 'x-branch-id': ids.branch });
const team = (userId: string) => as(userId, { 'x-team-id': ids.team });
const api = () => request(app.getHttpServer());

async function readXlsx(body: Buffer): Promise<unknown[][]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(body as unknown as ArrayBuffer);
  const rows: unknown[][] = [];
  wb.worksheets[0]!.eachRow((r) => rows.push((r.values as unknown[]).slice(1)));
  return rows;
}
const binary = (res: request.Response, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

beforeAll(async () => {
  const user = (name: string) =>
    prisma.user.create({ data: { email: `${tag}-${name}@example.com`, name } });
  ids.region = (await prisma.region.create({ data: { name: `${tag}區` } })).id;
  const area = await prisma.area.create({ data: { regionId: ids.region, name: `${tag}市` } });
  ids.branch = (
    await prisma.branch.create({
      data: { code: `${tag}-B`, name: `${tag}分校`, county: '臺北市', areaId: area.id },
    })
  ).id;
  ids.otherBranch = (
    await prisma.branch.create({ data: { code: `${tag}-C`, name: `${tag}二校`, county: '臺北市' } })
  ).id;
  ids.hq = (await user('hq')).id;
  ids.staff = (await user('staff')).id;
  ids.leader = (await user('leader')).id;
  ids.teacherUser = (await user('teacher')).id;
  ids.vendorUser = (await user('vendor')).id;
  ids.otherVendorUser = (await user('vendor2')).id;
  await prisma.userBranchRole.createMany({
    data: [
      { userId: ids.hq, branchId: null, role: 'HQ_ADMIN' },
      { userId: ids.staff, branchId: ids.branch, role: 'STAFF' },
      { userId: ids.leader, branchId: null, role: 'TEAM_LEADER' },
      { userId: ids.teacherUser, branchId: ids.branch, role: 'TEACHER' },
      { userId: ids.vendorUser, branchId: null, role: 'VENDOR' },
      { userId: ids.otherVendorUser, branchId: null, role: 'VENDOR' },
    ],
  });
  ids.teacher = (
    await prisma.teacher.create({ data: { name: `${tag} 王老師`, userId: ids.teacherUser } })
  ).id;
  ids.team = (
    await prisma.team.create({
      data: {
        regionId: ids.region,
        schoolLevel: 'JUNIOR',
        subject: '數學',
        name: `${tag}國中數學`,
        leaderId: ids.leader,
      },
    })
  ).id;
  await prisma.teamMember.create({ data: { teamId: ids.team, teacherId: ids.teacher } });

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app?.close();
  const users = await prisma.user.findMany({
    where: { email: { startsWith: tag } },
    select: { id: true, email: true },
  });
  const userIds = users.map((u) => u.id);
  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SET LOCAL session_replication_role = replica`);
    const branchIds = [ids.branch, ids.otherBranch];
    await tx.bookMovement.deleteMany({ where: { branchId: { in: branchIds } } });
    await tx.bookSettlement.deleteMany({ where: { branchId: { in: branchIds } } });
    await tx.bookOrderLine.deleteMany({ where: { order: { branchId: { in: branchIds } } } });
    await tx.bookOrder.deleteMany({ where: { branchId: { in: branchIds } } });
    await tx.book.deleteMany({ where: { teamId: ids.team } });
  });
  await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.emailOutbox.deleteMany({
    where: { OR: [{ to: { startsWith: tag } }, { to: { endsWith: `${tag}.example.com` } }] },
  });
  await prisma.user.updateMany({ where: { id: { in: userIds } }, data: { vendorId: null } });
  await prisma.vendor.deleteMany({ where: { name: { startsWith: tag } } });
  await prisma.teamMember.deleteMany({ where: { teamId: ids.team } });
  await prisma.team.deleteMany({ where: { id: ids.team } });
  await prisma.teacher.deleteMany({ where: { id: ids.teacher } });
  await prisma.userBranchRole.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.branch.deleteMany({ where: { id: { in: [ids.branch, ids.otherBranch] } } });
  await prisma.area.deleteMany({ where: { regionId: ids.region } });
  await prisma.region.deleteMany({ where: { id: ids.region } });
  await prisma.$disconnect();
});

describe('廠商', () => {
  it('只有總部可以建立廠商，並連結廠商帳號', async () => {
    await api()
      .post('/vendors')
      .set(as(ids.staff))
      .send({ name: `${tag}大地印刷` })
      .expect(403);
    const v = await api()
      .post('/vendors')
      .set(as(ids.hq))
      .send({ name: `${tag}大地印刷`, email: `orders@${tag}.example.com` })
      .expect(201);
    ids.vendor = v.body.id;
    ids.vendor2 = (
      await api()
        .post('/vendors')
        .set(as(ids.hq))
        .send({ name: `${tag}光明書局` })
        .expect(201)
    ).body.id;

    // 沒有「廠商」角色的帳號不能連結
    await api().put(`/vendors/${ids.vendor}/accounts/${ids.staff}`).set(as(ids.hq)).expect(422);
    const accounts = await api()
      .put(`/vendors/${ids.vendor}/accounts/${ids.vendorUser}`)
      .set(as(ids.hq))
      .expect(200);
    expect(accounts.body.map((a: { userId: string }) => a.userId)).toEqual([ids.vendorUser]);
    await api()
      .put(`/vendors/${ids.vendor2}/accounts/${ids.otherVendorUser}`)
      .set(as(ids.hq))
      .expect(200);

    const me = await api().get('/vendor/me').set(as(ids.vendorUser)).expect(200);
    expect(me.body.id).toBe(ids.vendor);
    await api().get('/vendor/me').set(as(ids.staff)).expect(403);
  });
});

describe('書單', () => {
  it('團隊負責人設定書單；其他人不能改', async () => {
    const create = (grade: number, title: string, vendorId: string) =>
      api()
        .post('/team/books')
        .set(team(ids.leader))
        .send({ term: '2027F', grade, title, vendorId, unitPrice: 250 });
    ids.bookG1 = (await create(1, '國一數學講義', ids.vendor).expect(201)).body.id;
    ids.bookG2 = (await create(2, '國二數學講義', ids.vendor).expect(201)).body.id;
    ids.bookOther = (await create(2, '國二數學題本', ids.vendor2).expect(201)).body.id;
    await create(2, '國二數學講義', ids.vendor).expect(409);

    await api()
      .post('/team/books')
      .set(team(ids.staff))
      .send({ term: '2027F', grade: 1, title: 'x', vendorId: ids.vendor })
      .expect(403);
    await api()
      .post('/team/books')
      .set(team(ids.leader))
      .send({ term: '2027X', grade: 1, title: 'x', vendorId: ids.vendor })
      .expect(400);

    const list = await api().get('/team/books?term=2027F').set(team(ids.leader)).expect(200);
    expect(list.body).toHaveLength(3);
  });

  it('複製書單到下一學期', async () => {
    const copied = await api()
      .post('/team/books/copy?from=2027F&to=2028S')
      .set(team(ids.leader))
      .expect(200);
    expect(copied.body.map((b: { title: string }) => b.title).sort()).toEqual([
      '國一數學講義',
      '國二數學講義',
      '國二數學題本',
    ]);
    // 再複製一次不會重複
    const again = await api()
      .post('/team/books/copy?from=2027F&to=2028S')
      .set(team(ids.leader))
      .expect(200);
    expect(again.body).toHaveLength(3);
  });

  it('分校只看得到所屬地區團隊的書', async () => {
    const res = await api().get('/books?term=2027F').set(branch(ids.staff)).expect(200);
    expect(res.body.map((b: { id: string }) => b.id).sort()).toEqual(
      [ids.bookG1, ids.bookG2, ids.bookOther].sort(),
    );
  });
});

describe('叫書與廠商', () => {
  it('叫書依廠商拆單，通知廠商帳號並寄信到廠商信箱', async () => {
    const res = await api()
      .post('/book-orders')
      .set(branch(ids.staff))
      .send({
        kind: 'INITIAL',
        lines: [
          { bookId: ids.bookG1, quantity: 30 },
          { bookId: ids.bookG2, quantity: 20 },
          { bookId: ids.bookOther, quantity: 5 },
        ],
        note: '開學前送到',
      })
      .expect(201);
    expect(res.body).toHaveLength(2);
    const main = res.body.find((o: { vendorId: string }) => o.vendorId === ids.vendor);
    ids.order = main.id;
    expect(main.totalQuantity).toBe(50);
    expect(main.status).toBe('ORDERED');

    const inbox = await api().get('/me/notifications').set(as(ids.vendorUser)).expect(200);
    expect(inbox.body.unread).toBe(1);
    expect(inbox.body.items[0].link).toBe(`/vendor/orders/${ids.order}`);
    const mails = await prisma.emailOutbox.findMany({
      where: { to: { in: [`orders@${tag}.example.com`, `${tag}-vendor@example.com`] } },
    });
    expect(mails.map((m) => m.to).sort()).toEqual(
      [`${tag}-vendor@example.com`, `orders@${tag}.example.com`].sort(),
    );
    expect(mails[0]!.body).toContain('國一數學講義');
  });

  it('同一本書不可重複，數量必須大於 0', async () => {
    await api()
      .post('/book-orders')
      .set(branch(ids.staff))
      .send({
        kind: 'INITIAL',
        lines: [
          { bookId: ids.bookG1, quantity: 1 },
          { bookId: ids.bookG1, quantity: 2 },
        ],
      })
      .expect(422);
    await api()
      .post('/book-orders')
      .set(branch(ids.staff))
      .send({ kind: 'INITIAL', lines: [{ bookId: ids.bookG1, quantity: 0 }] })
      .expect(400);
  });

  it('講師叫書只看得到自己的單', async () => {
    const res = await api()
      .post('/book-orders')
      .set(branch(ids.teacherUser))
      .send({ kind: 'RESTOCK', lines: [{ bookId: ids.bookG2, quantity: 3 }] })
      .expect(201);
    ids.teacherOrder = res.body[0].id;
    expect(res.body[0].teacherName).toBe(`${tag} 王老師`);

    const mine = await api().get('/book-orders').set(branch(ids.teacherUser)).expect(200);
    expect(mine.body.map((o: { id: string }) => o.id)).toEqual([ids.teacherOrder]);
    await api().get(`/book-orders/${ids.order}`).set(branch(ids.teacherUser)).expect(404);
    const all = await api().get('/book-orders').set(branch(ids.staff)).expect(200);
    expect(all.body).toHaveLength(3);
  });

  it('廠商只看得到自己的單；確認後分校收到通知', async () => {
    const list = await api().get('/vendor/orders').set(as(ids.otherVendorUser)).expect(200);
    expect(list.body).toHaveLength(1);
    await api().get(`/vendor/orders/${ids.order}`).set(as(ids.otherVendorUser)).expect(404);
    await api()
      .post(`/vendor/orders/${ids.order}/deliver`)
      .set(as(ids.vendorUser))
      .send({ deliveredOn: '2027-08-22' })
      .expect(409);

    const confirmed = await api()
      .post(`/vendor/orders/${ids.order}/confirm`)
      .set(as(ids.vendorUser))
      .send({ expectedDate: '2027-08-20' })
      .expect(200);
    expect(confirmed.body.status).toBe('IN_PRODUCTION');
    expect(confirmed.body.expectedDate).toBe('2027-08-20');

    const inbox = await api().get('/me/notifications').set(as(ids.staff)).expect(200);
    expect(inbox.body.items[0].title).toContain('已確認');
    // 已確認的單分校不能取消
    await api().post(`/book-orders/${ids.order}/cancel`).set(branch(ids.staff)).expect(409);
  });

  it('送達後自動記入分校書庫', async () => {
    await api()
      .post(`/vendor/orders/${ids.order}/deliver`)
      .set(as(ids.vendorUser))
      .send({ deliveredOn: '2027-08-22' })
      .expect(200);
    const stock = await api().get('/book-inventory?term=2027F').set(branch(ids.staff)).expect(200);
    const g1 = stock.body.find((s: { bookId: string }) => s.bookId === ids.bookG1);
    expect(g1).toMatchObject({ received: 30, issued: 0, remaining: 30, onOrder: 0 });
    const g2 = stock.body.find((s: { bookId: string }) => s.bookId === ids.bookG2);
    expect(g2).toMatchObject({ received: 20, remaining: 20, onOrder: 3 });
  });

  it('講師可以取消尚未確認的單，廠商收到通知', async () => {
    const res = await api()
      .post(`/book-orders/${ids.teacherOrder}/cancel`)
      .set(branch(ids.teacherUser))
      .expect(200);
    expect(res.body.status).toBe('CANCELLED');
    const inbox = await api().get('/me/notifications').set(as(ids.vendorUser)).expect(200);
    expect(inbox.body.items[0].kind).toBe('book_order.cancelled');
  });

  it('廠商匯出叫書單 Excel', async () => {
    const res = await api()
      .get('/vendor/orders/export.xlsx')
      .set(as(ids.vendorUser))
      .buffer(true)
      .parse(binary)
      .expect(200);
    const rows = await readXlsx(res.body as Buffer);
    expect(rows[0]).toContain('書名');
    expect(
      rows
        .slice(1)
        .map((r) => r[6])
        .sort(),
    ).toEqual(['國一數學講義', '國二數學講義', '國二數學講義']);
  });
});

describe('分校書庫', () => {
  it('發書不可超過剩餘；退回不可多於已發出', async () => {
    await api()
      .post(`/book-inventory/${ids.bookG1}/issue`)
      .set(branch(ids.staff))
      .send({ quantity: 31, occurredOn: '2027-09-01' })
      .expect(422);
    const issued = await api()
      .post(`/book-inventory/${ids.bookG1}/issue`)
      .set(branch(ids.staff))
      .send({ quantity: 28, occurredOn: '2027-09-01', note: '開學發書' })
      .expect(200);
    expect(issued.body).toMatchObject({ issued: 28, remaining: 2 });
    await api()
      .post(`/book-inventory/${ids.bookG1}/issue`)
      .set(branch(ids.staff))
      .send({ quantity: -29, occurredOn: '2027-09-02' })
      .expect(422);
    const returned = await api()
      .post(`/book-inventory/${ids.bookG1}/issue`)
      .set(branch(ids.staff))
      .send({ quantity: -1, occurredOn: '2027-09-02', note: '學生退班' })
      .expect(200);
    expect(returned.body).toMatchObject({ issued: 27, remaining: 3 });
    // 講師不能操作書庫
    await api()
      .post(`/book-inventory/${ids.bookG1}/issue`)
      .set(branch(ids.teacherUser))
      .send({ quantity: 1, occurredOn: '2027-09-02' })
      .expect(403);
  });

  it('入庫並記錄：結清後剩餘結轉為期初，紀錄保留', async () => {
    const s = await api()
      .post(`/book-inventory/${ids.bookG1}/settle`)
      .set(branch(ids.staff))
      .expect(200);
    expect(s.body).toMatchObject({ carried: 0, received: 30, issued: 27, remaining: 3 });

    const stock = await api().get('/book-inventory?term=2027F').set(branch(ids.staff)).expect(200);
    const g1 = stock.body.find((x: { bookId: string }) => x.bookId === ids.bookG1);
    expect(g1).toMatchObject({ carried: 3, received: 0, issued: 0, remaining: 3 });
    expect(g1.lastSettledAt).not.toBeNull();

    const moves = await api()
      .get(`/book-inventory/${ids.bookG1}/movements`)
      .set(branch(ids.staff))
      .expect(200);
    expect(moves.body).toHaveLength(4);
    expect(moves.body.filter((m: { settlementId: string | null }) => m.settlementId)).toHaveLength(
      3,
    );

    const xlsx = await api()
      .get('/book-inventory/settlements/export.xlsx?term=2027F')
      .set(branch(ids.staff))
      .buffer(true)
      .parse(binary)
      .expect(200);
    const rows = await readXlsx(xlsx.body as Buffer);
    expect(rows[1]).toEqual(expect.arrayContaining(['國一數學講義', 30, 27, 3]));
  });

  it('書庫紀錄不可修改或刪除', async () => {
    const m = await prisma.bookMovement.findFirstOrThrow({
      where: { branchId: ids.branch, settlementId: { not: null } },
    });
    await expect(
      prisma.bookMovement.update({ where: { id: m.id }, data: { quantity: 999 } }),
    ).rejects.toThrow(/ERP_CONFLICT/);
    await expect(prisma.bookMovement.delete({ where: { id: m.id } })).rejects.toThrow(
      /ERP_CONFLICT/,
    );
    await expect(
      prisma.bookSettlement.deleteMany({ where: { branchId: ids.branch } }),
    ).rejects.toThrow(/ERP_CONFLICT/);
  });
});

describe('統計', () => {
  it('總部依分校統計叫書、補書、發書', async () => {
    const res = await api().get('/book-stats?term=2027F').set(as(ids.hq)).expect(200);
    const mine = res.body.filter((r: { branchId: string }) => r.branchId === ids.branch);
    expect(mine.find((r: { bookId: string }) => r.bookId === ids.bookG1)).toMatchObject({
      initial: 30,
      restock: 0,
      issued: 27,
    });
    await api().get('/book-stats?term=2027F').set(as(ids.staff)).expect(403);
  });

  it('團隊負責人看各講師叫書量（不含取消）', async () => {
    const res = await api().get('/team/books/stats?term=2027F').set(team(ids.leader)).expect(200);
    expect(res.body.every((r: { teacherName: string }) => r.teacherName === '分校')).toBe(true);
  });
});

describe('排程提醒', () => {
  it('4 月提醒團隊負責人設定秋季書單，同一個月只發一次', async () => {
    const jobs = app.get(JobsService);
    const april = new Date('2027-04-10T02:00:00Z');
    await jobs.runNow(BookListReminderJob.NAME, april);
    await jobs.runNow(BookListReminderJob.NAME, april);
    const notes = await prisma.notification.findMany({
      where: { userId: ids.leader, kind: 'book_list.reminder' },
    });
    expect(notes).toHaveLength(1);
    expect(notes[0]!.title).toContain('2027F');
    // 其他月份不提醒
    expect(await jobs.runNow(BookListReminderJob.NAME, new Date('2027-05-10T02:00:00Z'))).toBe(0);
  });

  it('未設定 SMTP 時寄信排程只記錄並標記已寄出', async () => {
    delete process.env.SMTP_URL;
    await app.get(JobsService).runNow('email-sender');
    const mails = await prisma.emailOutbox.findMany({ where: { to: `orders@${tag}.example.com` } });
    expect(mails.length).toBeGreaterThan(0);
    expect(mails.every((m) => m.status === 'SENT' && m.sentAt)).toBe(true);
  });

  it('站內通知可標記已讀', async () => {
    const inbox = await api().get('/me/notifications').set(as(ids.leader)).expect(200);
    expect(inbox.body.unread).toBe(1);
    await api()
      .post(`/me/notifications/${inbox.body.items[0].id}/read`)
      .set(as(ids.leader))
      .expect(200);
    await api().post('/me/notifications/read-all').set(as(ids.staff)).expect(204);
    expect((await api().get('/me/notifications').set(as(ids.leader))).body.unread).toBe(0);
    expect((await api().get('/me/notifications').set(as(ids.staff))).body.unread).toBe(0);
  });
});
