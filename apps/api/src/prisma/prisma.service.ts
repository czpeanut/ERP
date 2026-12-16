import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient, prismaClientOptions } from '@erp/db';

/** 全域共用的 PrismaClient。連線在第一次查詢時才建立。 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super(prismaClientOptions());
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
