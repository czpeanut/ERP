/**
 * 錯誤格式、資料庫錯誤轉換、DTO 驗證、分頁、領域事件交易語意的端對端測試。
 * 會寫入資料的測試都在交易中進行並回復，或在 afterAll 清除。
 */
import 'reflect-metadata';
import { Body, Controller, Get, Injectable, INestApplication, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IsOptional, IsString } from 'class-validator';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '@erp/db';
import { AppModule } from '../src/app.module';
import { EnrollmentInvoicer } from '../src/billing/billing.service';
import { Public } from '../src/common/auth/access.decorators';
import { DEV_USER_HEADER } from '../src/common/auth/authentication.service';
import {
  type DomainEvent,
  DomainEventBus,
  OnDomainEvent,
} from '../src/common/events/domain-event-bus';
import { IsTaipeiDate, IsTwdAmount } from '../src/common/http/validators';
import { PrismaService } from '../src/prisma/prisma.service';

process.env.DEV_AUTH = 'true';

const prisma = createPrismaClient();
const tag = `h${Date.now()}`;
const fx = {} as Record<
  'branch' | 'branch2' | 'teacher' | 'course' | 'klass' | 'student' | 'hq',
  string
>;

class CreateThingDto {
  @IsTwdAmount() amount!: number;
  @IsTaipeiDate() date!: string;
  @IsOptional() @IsString() note?: string;
}

/** 回復交易用：在交易最後丟出，讓測試不留下資料。 */
class Rollback extends Error {}

@Controller('t')
class ProbeController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bus: DomainEventBus,
  ) {}

  private session(over: Record<string, unknown> = {}) {
    return {
      classId: fx.klass,
      branchId: fx.branch,
      seq: 1,
      teacherId: fx.teacher,
      startsAt: new Date('2031-03-04T11:00:00Z'),
      endsAt: new Date('2031-03-04T13:00:00Z'),
      ...over,
    };
  }

  @Post('session-overlap')
  @Public()
  async sessionOverlap() {
    await this.prisma.$transaction(async (tx) => {
      await tx.session.create({ data: this.session() });
      await tx.session.create({
        data: this.session({ startsAt: new Date('2031-03-04T12:00:00Z') }),
      });
      throw new Rollback();
    });
  }

  @Post('duplicate')
  @Public()
  async duplicate() {
    const existing = await this.prisma.branch.findUniqueOrThrow({ where: { id: fx.branch } });
    await this.prisma.branch.create({
      data: { code: existing.code, name: 'dup', county: '臺北市' },
    });
  }

  @Post('check')
  @Public()
  async check() {
    await this.prisma.class.create({
      data: {
        branchId: fx.branch,
        courseId: fx.course,
        code: `${tag}-bad`,
        name: 'bad',
        termStart: new Date('2031-01-01'),
        termEnd: new Date('2031-02-01'),
        totalSessions: 0,
        capacity: 10,
      },
    });
  }

  @Post('ledger')
  @Public()
  async ledger() {
    await this.prisma.$transaction(async (tx) => {
      const p = await tx.payment.create({
        data: {
          branchId: fx.branch,
          method: 'CASH',
          amount: 100,
          businessDate: new Date('2031-01-05'),
          receivedById: 't',
        },
      });
      await tx.payment.update({ where: { id: p.id }, data: { amount: 200 } });
      throw new Rollback();
    });
  }

  @Post('day-closed')
  @Public()
  async dayClosed() {
    await this.prisma.$transaction(async (tx) => {
      await tx.dailyClose.create({
        data: {
          branchId: fx.branch,
          businessDate: new Date('2031-01-06'),
          closedById: 't',
          totals: {},
        },
      });
      await tx.payment.create({
        data: {
          branchId: fx.branch,
          method: 'CASH',
          amount: 100,
          businessDate: new Date('2031-01-06'),
          receivedById: 't',
        },
      });
      throw new Rollback();
    });
  }

  @Post('not-found')
  @Public()
  async notFound() {
    await this.prisma.branch.update({
      where: { id: '00000000-0000-0000-0000-000000000000' },
      data: { name: 'x' },
    });
  }

  @Post('validate')
  @Public()
  validate(@Body() body: CreateThingDto) {
    return body;
  }

  @Get('explode')
  @Public()
  explode() {
    throw new Error('internal details that must not leak');
  }

  /** 發出 enrollment.created；mode=fail 時訂閱者會丟錯。發出者自己也寫一筆稽核紀錄。 */
  @Post('publish')
  @Public()
  async publish(@Body() body: { mode?: string }) {
    await this.prisma.$transaction(async (tx) => {
      await tx.auditLog.create({
        data: { action: 'pub', entity: tag, entityId: body.mode ?? 'ok' },
      });
      await this.bus.publish(tx, 'enrollment.created', {
        actorUserId: null,
        enrollmentId: body.mode ?? 'ok',
        studentId: fx.student,
        classId: fx.klass,
        branchId: fx.branch,
        startSessionSeq: 1,
      });
    });
    return { ok: true };
  }
}

@Injectable()
class ProbeListener {
  @OnDomainEvent('enrollment.created')
  async onEnrollment(event: DomainEvent<'enrollment.created'>) {
    await event.tx.auditLog.create({
      data: { action: 'sub', entity: tag, entityId: event.payload.enrollmentId },
    });
    if (event.payload.enrollmentId === 'fail') throw new Error('subscriber failed');
  }
}

let app: INestApplication;

beforeAll(async () => {
  fx.branch = (
    await prisma.branch.create({ data: { code: `${tag}-A`, name: 'A', county: '臺北市' } })
  ).id;
  fx.branch2 = (
    await prisma.branch.create({ data: { code: `${tag}-B`, name: 'B', county: '新北市' } })
  ).id;
  fx.teacher = (await prisma.teacher.create({ data: { name: 't' } })).id;
  fx.course = (
    await prisma.course.create({ data: { code: `${tag}-C`, name: 'c', subject: 's' } })
  ).id;
  fx.klass = (
    await prisma.class.create({
      data: {
        branchId: fx.branch,
        courseId: fx.course,
        code: `${tag}-K`,
        name: 'k',
        termStart: new Date('2031-01-01'),
        termEnd: new Date('2031-06-01'),
        totalSessions: 12,
        capacity: 10,
      },
    })
  ).id;
  fx.student = (await prisma.student.create({ data: { code: `${tag}-S`, name: 's' } })).id;
  const hq = await prisma.user.create({ data: { email: `${tag}@example.com`, name: 'hq' } });
  fx.hq = hq.id;
  await prisma.userBranchRole.create({ data: { userId: hq.id, branchId: null, role: 'HQ_ADMIN' } });

  const ref = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [ProbeController],
    providers: [ProbeListener],
  })
    // 這裡的事件帶的是假的 enrollmentId，不要讓帳務模組真的開帳單
    .overrideProvider(EnrollmentInvoicer)
    .useValue({})
    .compile();
  app = ref.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app?.close();
  await prisma.auditLog.deleteMany({ where: { entity: tag } });
  await prisma.userBranchRole.deleteMany({ where: { userId: fx.hq } });
  await prisma.user.deleteMany({ where: { id: fx.hq } });
  await prisma.class.deleteMany({ where: { code: { startsWith: tag } } });
  await prisma.course.deleteMany({ where: { id: fx.course } });
  await prisma.teacher.deleteMany({ where: { id: fx.teacher } });
  await prisma.student.deleteMany({ where: { id: fx.student } });
  await prisma.branch.deleteMany({ where: { code: { startsWith: tag } } });
  await prisma.$disconnect();
});

const post = (path: string, body?: object) =>
  request(app.getHttpServer())
    .post(path)
    .send(body ?? {});

describe('資料庫錯誤 → 錯誤回應', () => {
  it('老師時段重疊 → 409 SESSION_CONFLICT', async () => {
    const res = await post('/t/session-overlap').expect(409);
    expect(res.body).toEqual({
      statusCode: 409,
      code: 'SESSION_CONFLICT',
      message: '老師在這個時段已有其他課程',
      details: { constraint: 'sessions_teacher_no_overlap' },
    });
  });

  it('唯一值重複 → 409 DUPLICATE', async () => {
    const res = await post('/t/duplicate').expect(409);
    expect(res.body).toMatchObject({
      code: 'DUPLICATE',
      details: { constraint: 'branches_code_key' },
    });
  });

  it('CHECK 約束 → 422 CONSTRAINT_VIOLATION', async () => {
    const res = await post('/t/check').expect(422);
    expect(res.body).toMatchObject({
      code: 'CONSTRAINT_VIOLATION',
      details: { constraint: 'classes_total_sessions_chk' },
    });
  });

  it('修改帳務紀錄 → 409 LEDGER_IMMUTABLE', async () => {
    const res = await post('/t/ledger').expect(409);
    expect(res.body.code).toBe('LEDGER_IMMUTABLE');
    expect(res.body.message).toMatch(/payments 不可 UPDATE/);
    expect(res.body.message).not.toMatch(/ERP_/);
  });

  it('已日結仍收款 → 409 DAY_CLOSED', async () => {
    const res = await post('/t/day-closed').expect(409);
    expect(res.body.code).toBe('DAY_CLOSED');
    expect(res.body.message).toMatch(/已日結/);
  });

  it('更新不存在的資料 → 404 NOT_FOUND', async () => {
    const res = await post('/t/not-found').expect(404);
    expect(res.body.code).toBe('NOT_FOUND');
  });

  it('未預期的錯誤 → 500 INTERNAL，不洩漏內部訊息', async () => {
    const res = await request(app.getHttpServer()).get('/t/explode').expect(500);
    expect(res.body).toEqual({
      statusCode: 500,
      code: 'INTERNAL',
      message: '系統發生錯誤，請稍後再試',
    });
  });
});

describe('既有的 HTTP 錯誤也用統一格式', () => {
  it('未登入 → 401 UNAUTHENTICATED', async () => {
    const res = await request(app.getHttpServer()).get('/me/branches').expect(401);
    expect(res.body).toEqual({ statusCode: 401, code: 'UNAUTHENTICATED', message: '請先登入' });
  });

  it('沒有分校權限 → 403 FORBIDDEN', async () => {
    const res = await request(app.getHttpServer())
      .get('/branches/current')
      .set(DEV_USER_HEADER, fx.hq)
      .expect(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });
});

describe('DTO 驗證', () => {
  it('合法的請求通過', async () => {
    const res = await post('/t/validate', { amount: 12000, date: '2027-03-01' }).expect(201);
    expect(res.body).toEqual({ amount: 12000, date: '2027-03-01' });
  });

  it('金額不是整數、日期格式錯誤 → 400 VALIDATION_FAILED，列出原因', async () => {
    const res = await post('/t/validate', { amount: 99.5, date: '2027/03/01' }).expect(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
    expect(res.body.details.errors).toEqual(
      expect.arrayContaining(['amount 必須是整數元', 'date 必須是 YYYY-MM-DD 格式']),
    );
  });

  it('帶了未宣告的欄位 → 400', async () => {
    const res = await post('/t/validate', { amount: 1, date: '2027-03-01', branchId: 'x' }).expect(
      400,
    );
    expect(res.body.code).toBe('VALIDATION_FAILED');
  });
});

describe('分頁', () => {
  const list = (qs: string) =>
    request(app.getHttpServer()).get(`/branches?${qs}`).set(DEV_USER_HEADER, fx.hq);

  it('回傳 items / total / page / pageSize', async () => {
    const res = await list(`q=${tag}&pageSize=1`).expect(200);
    expect(res.body).toMatchObject({ total: 2, page: 1, pageSize: 1 });
    expect(res.body.items).toHaveLength(1);
    const page2 = await list(`q=${tag}&pageSize=1&page=2`).expect(200);
    expect(page2.body.items[0].id).not.toBe(res.body.items[0].id);
  });

  it('pageSize 超過上限 → 400', async () => {
    await list('pageSize=500').expect(400);
  });
});

describe('領域事件', () => {
  const rows = (entityId: string) => prisma.auditLog.findMany({ where: { entity: tag, entityId } });

  it('訂閱者在同一個交易內處理', async () => {
    await post('/t/publish', { mode: 'ok' }).expect(201);
    const got = (await rows('ok')).map((r) => r.action).sort();
    expect(got).toEqual(['pub', 'sub']);
  });

  it('訂閱者丟錯 → 整個交易回復（發出者的寫入也不留下）', async () => {
    await post('/t/publish', { mode: 'fail' }).expect(500);
    expect(await rows('fail')).toEqual([]);
  });
});
