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
  phone: true,
  userId: true,
  active: true,
} satisfies Prisma.TeacherSelect;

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
    return toPage(items, total, query);
  }

  async get(id: string): Promise<TeacherDto> {
    const teacher = await this.prisma.teacher.findUnique({ where: { id }, select: teacherSelect });
    if (!teacher) throw teacherNotFound();
    return teacher;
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
    return teacher;
  }

  async create(dto: CreateTeacherDto): Promise<TeacherDto> {
    return this.prisma.$transaction(async (tx) => {
      const teacher = await tx.teacher.create({
        data: { name: dto.name, phone: dto.phone ?? null, userId: dto.userId ?? null },
        select: teacherSelect,
      });
      await this.audit.record(
        { action: 'create', entity: 'teachers', entityId: teacher.id, after: teacher },
        tx,
      );
      return teacher;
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
          ...(dto.userId !== undefined ? { userId: dto.userId } : {}),
          ...(dto.active !== undefined ? { active: dto.active } : {}),
        },
        select: teacherSelect,
      });
      await this.audit.record(
        { action: 'update', entity: 'teachers', entityId: id, before, after },
        tx,
      );
      return after;
    });
  }
}
