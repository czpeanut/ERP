import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, Teacher } from '@erp/db';
import { ErrorCode } from '@erp/shared';
import { type Page, pageArgs, toPage } from '../../common/http/pagination';
import { AuditService } from '../../core/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import type {
  CreateTeacherDto,
  TeacherDto,
  TeacherListQueryDto,
  UpdateTeacherDto,
} from './teachers.dto';

const teacherSelect = {
  id: true,
  name: true,
  stageName: true,
  subject: true,
  phone: true,
  userId: true,
  active: true,
  areas: { select: { areaId: true }, orderBy: { areaId: 'asc' } },
  teams: {
    select: { isPrimary: true, team: { select: { id: true, name: true } } },
    orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
  },
} satisfies Prisma.TeacherSelect;
type TeacherRow = Prisma.TeacherGetPayload<{ select: typeof teacherSelect }>;

function toDto(t: TeacherRow): TeacherDto {
  return {
    id: t.id,
    name: t.name,
    stageName: t.stageName,
    subject: t.subject,
    areaIds: t.areas.map((a) => a.areaId),
    teams: t.teams.map((m) => ({ id: m.team.id, name: m.team.name, isPrimary: m.isPrimary })),
    phone: t.phone,
    userId: t.userId,
    active: t.active,
  };
}

export function teacherNotFound(): NotFoundException {
  return new NotFoundException({ code: ErrorCode.NOT_FOUND, message: '找不到這位老師' });
}

@Injectable()
export class TeachersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: TeacherListQueryDto): Promise<Page<TeacherDto>> {
    const where: Prisma.TeacherWhereInput = {
      ...(query.active ? { active: true } : {}),
      ...(query.teamId ? { teams: { some: { teamId: query.teamId } } } : {}),
      ...(query.areaId ? { areas: { some: { areaId: query.areaId } } } : {}),
      ...(query.q
        ? { OR: [{ name: { contains: query.q } }, { phone: { contains: query.q } }] }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.teacher.findMany({
        where,
        select: teacherSelect,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.teacher.count({ where }),
    ]);
    return toPage(items.map(toDto), total, query);
  }

  async get(id: string): Promise<TeacherDto> {
    const teacher = await this.prisma.teacher.findUnique({ where: { id }, select: teacherSelect });
    if (!teacher) throw teacherNotFound();
    return toDto(teacher);
  }

  /** 取得老師（含 userId，供權限判斷），找不到時丟 404。 */
  async require(id: string): Promise<Pick<Teacher, 'id' | 'userId' | 'active'>> {
    const teacher = await this.prisma.teacher.findUnique({
      where: { id },
      select: { id: true, userId: true, active: true },
    });
    if (!teacher) throw teacherNotFound();
    return teacher;
  }

  async findByUser(userId: string): Promise<TeacherDto> {
    const teacher = await this.prisma.teacher.findUnique({
      where: { userId },
      select: teacherSelect,
    });
    if (!teacher) {
      throw new NotFoundException({
        code: ErrorCode.NOT_FOUND,
        message: '這個帳號沒有對應的老師資料',
      });
    }
    return toDto(teacher);
  }

  async create(dto: CreateTeacherDto): Promise<TeacherDto> {
    return this.prisma.$transaction(async (tx) => {
      const teacher = await tx.teacher.create({
        data: {
          name: dto.name,
          stageName: dto.stageName ?? null,
          subject: dto.subject ?? null,
          phone: dto.phone ?? null,
          userId: dto.userId ?? null,
          areas: dto.areaIds?.length
            ? { create: [...new Set(dto.areaIds)].map((areaId) => ({ areaId })) }
            : undefined,
        },
        select: teacherSelect,
      });
      const dtoOut = toDto(teacher);
      await this.audit.record(
        { action: 'create', entity: 'teachers', entityId: teacher.id, after: dtoOut },
        tx,
      );
      return dtoOut;
    });
  }

  async update(id: string, dto: UpdateTeacherDto): Promise<TeacherDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.teacher.findUnique({ where: { id }, select: teacherSelect });
      if (!before) throw teacherNotFound();
      const after = await tx.teacher.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
          ...(dto.stageName !== undefined ? { stageName: dto.stageName } : {}),
          ...(dto.subject !== undefined ? { subject: dto.subject } : {}),
          ...(dto.areaIds !== undefined
            ? {
                areas: {
                  deleteMany: {},
                  create: [...new Set(dto.areaIds)].map((areaId) => ({ areaId })),
                },
              }
            : {}),
          ...(dto.userId !== undefined ? { userId: dto.userId } : {}),
          ...(dto.active !== undefined ? { active: dto.active } : {}),
        },
        select: teacherSelect,
      });
      const afterDto = toDto(after);
      await this.audit.record(
        {
          action: 'update',
          entity: 'teachers',
          entityId: id,
          before: toDto(before),
          after: afterDto,
        },
        tx,
      );
      return afterDto;
    });
  }
}
