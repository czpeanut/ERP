import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Prisma } from '@erp/db';
import { fromTaipeiLocal } from '@erp/shared';
import { BranchScoped, CurrentBranch, HqOnly } from '../../common/auth/access.decorators';
import { ApiPageResponse, type Page, pageArgs, toPage } from '../../common/http/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditLogDto, AuditLogQueryDto, HqAuditLogQueryDto } from './audit-logs.dto';

const DAY_MS = 24 * 60 * 60 * 1000;

@ApiTags('audit-logs')
@Controller('audit-logs')
export class AuditLogsController {
  constructor(private readonly prisma: PrismaService) {}

  /** 目前分校的稽核日誌（分校主任；總部管理者也可進入任一分校查看）。 */
  @Get()
  @BranchScoped('BRANCH_MANAGER')
  @ApiPageResponse(AuditLogDto)
  list(
    @CurrentBranch() branchId: string,
    @Query() query: AuditLogQueryDto,
  ): Promise<Page<AuditLogDto>> {
    return this.search({ ...filters(query), branchId }, query);
  }

  /** 所有分校的稽核日誌（總部），可用 branchId 篩選。 */
  @Get('all')
  @HqOnly()
  @ApiPageResponse(AuditLogDto)
  listAll(@Query() query: HqAuditLogQueryDto): Promise<Page<AuditLogDto>> {
    return this.search(
      { ...filters(query), ...(query.branchId ? { branchId: query.branchId } : {}) },
      query,
    );
  }

  private async search(
    where: Prisma.AuditLogWhereInput,
    query: AuditLogQueryDto,
  ): Promise<Page<AuditLogDto>> {
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...pageArgs(query),
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    const userIds = [...new Set(rows.flatMap((r) => (r.userId ? [r.userId] : [])))];
    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, name: true },
        })
      : [];
    const names = new Map(users.map((u) => [u.id, u.name]));
    const items = rows.map((r): AuditLogDto => ({
      id: r.id.toString(),
      userId: r.userId,
      userName: r.userId ? (names.get(r.userId) ?? null) : null,
      branchId: r.branchId,
      action: r.action,
      entity: r.entity,
      entityId: r.entityId,
      before: r.before,
      after: r.after,
      ip: r.ip,
      createdAt: r.createdAt.toISOString(),
    }));
    return toPage(items, total, query);
  }
}

function filters(q: AuditLogQueryDto): Prisma.AuditLogWhereInput {
  const createdAt: Prisma.DateTimeFilter = {};
  if (q.from) createdAt.gte = fromTaipeiLocal(q.from, '00:00');
  if (q.to) createdAt.lt = new Date(fromTaipeiLocal(q.to, '00:00').getTime() + DAY_MS);
  return {
    ...(q.entity ? { entity: q.entity } : {}),
    ...(q.entityId ? { entityId: q.entityId } : {}),
    ...(q.action ? { action: q.action } : {}),
    ...(q.userId ? { userId: q.userId } : {}),
    ...(q.from || q.to ? { createdAt } : {}),
  };
}
