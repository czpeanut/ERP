import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client';

export * from './generated/prisma/client';

/** PrismaClient 的建構參數（Prisma 7 需透過 driver adapter 連線）。 */
export function prismaClientOptions(databaseUrl = process.env.DATABASE_URL) {
  if (!databaseUrl) throw new Error('DATABASE_URL 未設定');
  return { adapter: new PrismaPg({ connectionString: databaseUrl }) };
}

export function createPrismaClient(databaseUrl = process.env.DATABASE_URL): PrismaClient {
  return new PrismaClient(prismaClientOptions(databaseUrl));
}
