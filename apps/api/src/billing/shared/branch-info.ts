import { Injectable } from '@nestjs/common';
import type { Prisma } from '@erp/db';
import { PrismaService } from '../../prisma/prisma.service';
import { notFound } from './errors';

/** 收據需要的分校資料。 */
export interface BranchInfo {
  id: string;
  /** 收據字軌前綴，例如 "TPE-01" */
  code: string;
  name: string;
  address: string | null;
  phone: string | null;
}

/**
 * 讀取分校資料（收據字軌、收據上的補習班名稱與地址）。
 *
 * TODO(#41)：分校資料屬於 A3。`BranchesService` 匯出後改為呼叫它，刪除這裡對 `branches` 的直接查詢。
 * 帳務模組只有這一個地方讀取 `branches`，替換時只要改這個檔案。
 */
@Injectable()
export class BranchInfoReader {
  constructor(private readonly prisma: PrismaService) {}

  async find(branchId: string, db: Prisma.TransactionClient = this.prisma): Promise<BranchInfo> {
    const b = await db.branch.findUnique({
      where: { id: branchId },
      select: { id: true, code: true, name: true, address: true, phone: true },
    });
    if (!b) throw notFound('找不到這個分校');
    return b;
  }
}
