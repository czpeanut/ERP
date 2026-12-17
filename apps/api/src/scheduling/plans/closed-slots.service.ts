import { Injectable } from '@nestjs/common';
import type { BranchClosedSlot } from '@erp/db';
import { AuditService } from '../../core/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { invalid, notFound } from '../shared/errors';
import type { ClosedSlotDto, CreateClosedSlotDto } from './plans.dto';

/** 分校每週固定的不營業時段；排課規則不可落在這些時段（見 ClassSchedulesService）。 */
@Injectable()
export class ClosedSlotsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(branchId: string): Promise<ClosedSlotDto[]> {
    const rows = await this.prisma.branchClosedSlot.findMany({
      where: { branchId },
      orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }],
    });
    return rows.map(toDto);
  }

  async create(branchId: string, dto: CreateClosedSlotDto): Promise<ClosedSlotDto> {
    if (dto.startMinute >= dto.endMinute) throw invalid('開始時刻必須早於結束時刻');
    return this.prisma.$transaction(async (tx) => {
      const created = toDto(
        await tx.branchClosedSlot.create({
          data: {
            branchId,
            weekday: dto.weekday,
            startMinute: dto.startMinute,
            endMinute: dto.endMinute,
            note: dto.note?.trim() || null,
          },
        }),
      );
      await this.audit.record(
        { action: 'create', entity: 'branch_closed_slots', entityId: created.id, after: created },
        tx,
      );
      return created;
    });
  }

  async remove(branchId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.branchClosedSlot.findFirst({ where: { id, branchId } });
      if (!existing) throw notFound('找不到這個不營業時段');
      await tx.branchClosedSlot.delete({ where: { id } });
      await this.audit.record(
        {
          action: 'delete',
          entity: 'branch_closed_slots',
          entityId: id,
          before: toDto(existing),
        },
        tx,
      );
    });
  }
}

function toDto(s: BranchClosedSlot): ClosedSlotDto {
  return {
    id: s.id,
    branchId: s.branchId,
    weekday: s.weekday,
    startMinute: s.startMinute,
    endMinute: s.endMinute,
    note: s.note,
  };
}
