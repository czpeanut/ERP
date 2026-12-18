/** 試用環境的示範帳號清單：只在 DEV_AUTH=true 且非 production 時回應。 */
import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '@erp/db';
import { AppModule } from '../src/app.module';

const prisma = createPrismaClient();
const email = `demo${Date.now()}@example.com`;
let app: INestApplication;
let userId: string;
const original = { dev: process.env.DEV_AUTH, env: process.env.NODE_ENV };

beforeAll(async () => {
  const user = await prisma.user.create({ data: { email, name: '示範帳號' } });
  userId = user.id;
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterEach(() => {
  process.env.DEV_AUTH = original.dev;
  process.env.NODE_ENV = original.env;
});

afterAll(async () => {
  await app?.close();
  await prisma.user.delete({ where: { id: userId } });
  await prisma.$disconnect();
});

describe('GET /dev/demo-users', () => {
  it('DEV_AUTH=true 時列出啟用中的帳號', async () => {
    process.env.DEV_AUTH = 'true';
    const res = await request(app.getHttpServer()).get('/dev/demo-users').expect(200);
    const users = res.body as { id: string; email: string; roles: string[] }[];
    expect(users.length).toBeGreaterThan(0);
    expect(users.length).toBeLessThanOrEqual(30);
    for (const u of users) expect(Array.isArray(u.roles)).toBe(true);
  });

  it('未開啟 DEV_AUTH 時回 404', async () => {
    process.env.DEV_AUTH = 'false';
    await request(app.getHttpServer()).get('/dev/demo-users').expect(404);
  });

  it('production 即使 DEV_AUTH=true 也回 404', async () => {
    process.env.DEV_AUTH = 'true';
    process.env.NODE_ENV = 'production';
    await request(app.getHttpServer()).get('/dev/demo-users').expect(404);
  });
});
