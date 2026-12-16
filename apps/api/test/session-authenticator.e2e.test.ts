/**
 * 登入擴充點（SessionAuthenticator）的測試：A3 的正式登入透過它接入，權限守衛不用改。
 */
import 'reflect-metadata';
import { Injectable, INestApplication, OnModuleInit } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '@erp/db';
import { AppModule } from '../src/app.module';
import type { ErpRequest } from '../src/common/auth/access.decorators';
import {
  AuthenticationService,
  DEV_USER_HEADER,
  type SessionAuthenticator,
} from '../src/common/auth/authentication.service';
import { readCookie, SESSION_COOKIE } from '../src/common/auth/cookies';

const prisma = createPrismaClient();
const tag = `s${Date.now()}`;
const ids = {} as Record<'active' | 'inactive', string>;

/** 測試用：cookie 值 "token-<userId>" 對應到該使用者。 */
@Injectable()
class FakeSessionAuthenticator implements SessionAuthenticator, OnModuleInit {
  constructor(private readonly auth: AuthenticationService) {}

  onModuleInit() {
    this.auth.registerSessionAuthenticator(this);
  }

  async authenticate(req: ErpRequest) {
    const token = readCookie(req, SESSION_COOKIE);
    return token?.startsWith('token-') ? token.slice('token-'.length) : null;
  }
}

let app: INestApplication;

beforeAll(async () => {
  const user = (name: string, active: boolean) =>
    prisma.user.create({ data: { email: `${tag}-${name}@example.com`, name, active } });
  ids.active = (await user('active', true)).id;
  ids.inactive = (await user('inactive', false)).id;
  await prisma.userBranchRole.createMany({
    data: [
      { userId: ids.active, branchId: null, role: 'HQ_ADMIN' },
      { userId: ids.inactive, branchId: null, role: 'HQ_ADMIN' },
    ],
  });

  const ref = await Test.createTestingModule({
    imports: [AppModule],
    providers: [FakeSessionAuthenticator],
  }).compile();
  app = ref.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app?.close();
  const userIds = Object.values(ids);
  await prisma.userBranchRole.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

const me = () => request(app.getHttpServer()).get('/me/branches');

describe('SessionAuthenticator', () => {
  it('以 Session cookie 登入', async () => {
    await me().set('Cookie', `other=1; ${SESSION_COOKIE}=token-${ids.active}`).expect(200);
  });

  it('沒有或無效的 cookie → 401', async () => {
    await me().expect(401);
    await me().set('Cookie', `${SESSION_COOKIE}=garbage`).expect(401);
  });

  it('已停用的使用者即使 Session 有效也 → 401', async () => {
    await me().set('Cookie', `${SESSION_COOKIE}=token-${ids.inactive}`).expect(401);
  });

  it('開發用標頭只在 DEV_AUTH=true 時有效，且優先於 cookie', async () => {
    const prev = process.env.DEV_AUTH;
    try {
      process.env.DEV_AUTH = 'true';
      await me().set(DEV_USER_HEADER, ids.active).expect(200);
      process.env.DEV_AUTH = 'false';
      await me().set(DEV_USER_HEADER, ids.active).expect(401);
      await me()
        .set(DEV_USER_HEADER, ids.active)
        .set('Cookie', `${SESSION_COOKIE}=token-${ids.active}`)
        .expect(200);
    } finally {
      process.env.DEV_AUTH = prev;
    }
  });

  it('第二個實作註冊時丟出錯誤', () => {
    const auth = app.get(AuthenticationService);
    expect(() => auth.registerSessionAuthenticator({ authenticate: async () => null })).toThrow(
      /已註冊過/,
    );
  });
});

describe('readCookie', () => {
  const req = (cookie?: string) => ({ headers: { cookie } }) as ErpRequest;

  it('讀取指定 cookie 並解碼', () => {
    expect(readCookie(req('a=1; erp_session=abc%3D; b=2'), 'erp_session')).toBe('abc=');
    expect(readCookie(req('a=1'), 'erp_session')).toBeNull();
    expect(readCookie(req(undefined), 'erp_session')).toBeNull();
  });
});
