import { Injectable } from '@nestjs/common';
import type { Course, Prisma } from '@erp/db';
import { type Page, pageArgs, toPage } from '../../common/http/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { notFound } from '../shared/not-found';
import type {
  CourseDto,
  CourseListQueryDto,
  CreateCourseDto,
  UpdateCourseDto,
} from './courses.dto';

@Injectable()
export class CoursesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: CourseListQueryDto): Promise<Page<CourseDto>> {
    const where: Prisma.CourseWhereInput = {
      ...(query.active ? { active: true } : {}),
      ...(query.subject ? { subject: query.subject } : {}),
      ...(query.q
        ? {
            OR: [
              { code: { contains: query.q, mode: 'insensitive' } },
              { name: { contains: query.q } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.course.findMany({ where, orderBy: { code: 'asc' }, ...pageArgs(query) }),
      this.prisma.course.count({ where }),
    ]);
    return toPage(rows.map(toCourseDto), total, query);
  }

  async get(id: string): Promise<CourseDto> {
    const course = await this.prisma.course.findUnique({ where: { id } });
    if (!course) throw notFound('找不到這門課程');
    return toCourseDto(course);
  }

  create(dto: CreateCourseDto): Promise<CourseDto> {
    return this.prisma.$transaction(async (tx) => {
      const course = await tx.course.create({
        data: {
          code: dto.code,
          name: dto.name,
          subject: dto.subject,
          gradeLevel: dto.gradeLevel ?? null,
          defaultHourlyRate: dto.defaultHourlyRate ?? null,
        },
      });
      await this.audit.record(
        { action: 'create', entity: 'courses', entityId: course.id, after: course },
        tx,
      );
      return toCourseDto(course);
    });
  }

  update(id: string, dto: UpdateCourseDto): Promise<CourseDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.course.findUnique({ where: { id } });
      if (!before) throw notFound('找不到這門課程');
      const after = await tx.course.update({ where: { id }, data: dto });
      await this.audit.record(
        { action: 'update', entity: 'courses', entityId: id, before, after },
        tx,
      );
      return toCourseDto(after);
    });
  }

  /**
   * 停用課程（不實際刪除）：班級與鐘點費率仍會參照這門課程。
   * 停用後不能再用來開新班級，既有班級不受影響。
   */
  deactivate(id: string): Promise<CourseDto> {
    return this.update(id, { active: false });
  }
}

function toCourseDto(c: Course): CourseDto {
  return {
    id: c.id,
    code: c.code,
    name: c.name,
    subject: c.subject,
    gradeLevel: c.gradeLevel,
    defaultHourlyRate: c.defaultHourlyRate,
    active: c.active,
  };
}
