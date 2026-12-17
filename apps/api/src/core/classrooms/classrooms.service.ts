import { Injectable } from '@nestjs/common';
import type { Classroom, Prisma } from '@erp/db';
import { type Page, pageArgs, toPage } from '../../common/http/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { notFound } from '../shared/not-found';
import type {
  ClassroomDto,
  ClassroomListQueryDto,
  CreateClassroomDto,
  UpdateClassroomDto,
} from './classrooms.dto';

/** 給其他模組使用的教室資料。 */
export interface ClassroomInfo {
  id: string;
  branchId: string;
  name: string;
  capacity: number;
  active: boolean;
}

/** 教室屬於分校；所有查詢都以 branchId 過濾。 */
@Injectable()
export class ClassroomsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ───────────── 給其他模組使用 ─────────────

  /** 取得分校內的教室（含停用的）；不存在或不屬於該分校時 404。可傳入目前的交易。 */
  async findInBranch(
    branchId: string,
    classroomId: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<ClassroomInfo> {
    return toClassroomDto(await this.find(db, branchId, classroomId));
  }

  /**
   * 教室名稱（id → name），給課表回應使用。指定 branchId 時只查該分校的教室；
   * 老師的跨分校課表可省略 branchId。不存在的 ID 不出現在結果中。
   */
  async namesByIds(
    ids: string[],
    opts: { branchId?: string; db?: Prisma.TransactionClient } = {},
  ): Promise<Map<string, string>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const rows = await (opts.db ?? this.prisma).classroom.findMany({
      where: { id: { in: unique }, ...(opts.branchId ? { branchId: opts.branchId } : {}) },
      select: { id: true, name: true },
    });
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  /** 分校目前可用（未停用）的教室數，給排課檢查教室是否足夠。 */
  activeCount(branchId: string, db: Prisma.TransactionClient = this.prisma): Promise<number> {
    return db.classroom.count({ where: { branchId, active: true } });
  }

  // ───────────── API ─────────────

  async list(branchId: string, query: ClassroomListQueryDto): Promise<Page<ClassroomDto>> {
    const where: Prisma.ClassroomWhereInput = {
      branchId,
      ...(query.active ? { active: true } : {}),
      ...(query.q ? { name: { contains: query.q, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.classroom.findMany({ where, orderBy: { name: 'asc' }, ...pageArgs(query) }),
      this.prisma.classroom.count({ where }),
    ]);
    return toPage(rows.map(toClassroomDto), total, query);
  }

  async get(branchId: string, id: string): Promise<ClassroomDto> {
    return toClassroomDto(await this.find(this.prisma, branchId, id));
  }

  create(branchId: string, dto: CreateClassroomDto): Promise<ClassroomDto> {
    return this.prisma.$transaction(async (tx) => {
      const room = await tx.classroom.create({
        data: { branchId, name: dto.name, capacity: dto.capacity },
      });
      await this.audit.record(
        { action: 'create', entity: 'classrooms', entityId: room.id, after: room },
        tx,
      );
      return toClassroomDto(room);
    });
  }

  update(branchId: string, id: string, dto: UpdateClassroomDto): Promise<ClassroomDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.find(tx, branchId, id);
      const after = await tx.classroom.update({ where: { id: before.id }, data: dto });
      await this.audit.record(
        { action: 'update', entity: 'classrooms', entityId: id, before, after },
        tx,
      );
      return toClassroomDto(after);
    });
  }

  /**
   * 停用教室（不實際刪除）：課表與歷史課堂仍會參照這間教室。
   * 停用後不出現在預設列表，也不能再排新課。
   */
  deactivate(branchId: string, id: string): Promise<ClassroomDto> {
    return this.update(branchId, id, { active: false });
  }

  private async find(
    db: Prisma.TransactionClient,
    branchId: string,
    id: string,
  ): Promise<Classroom> {
    const room = await db.classroom.findFirst({ where: { id, branchId } });
    if (!room) throw notFound('找不到這間教室');
    return room;
  }
}

function toClassroomDto(r: Classroom): ClassroomDto {
  return { id: r.id, branchId: r.branchId, name: r.name, capacity: r.capacity, active: r.active };
}
