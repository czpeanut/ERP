import { ConflictException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { Prisma, type Student } from '@erp/db';
import { ErrorCode, type EnrollmentStatus } from '@erp/shared';
import { type Page, pageArgs, toPage } from '../../common/http/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { GuardiansService } from '../guardians/guardians.service';
import { fromDbDate, toDbDate } from '../shared/dates';
import { notFound } from '../shared/not-found';
import { PHONE_DIGITS_SQL, phoneDigits } from '../shared/phone';
import { nextStudentCode } from './student-code';
import type {
  CreateStudentDto,
  DuplicateCandidateDto,
  LinkGuardianDto,
  StudentDetailDto,
  StudentDto,
  StudentListQueryDto,
  UpdateStudentDto,
} from './students.dto';

/**
 * 學生資料全公司共用（可在多個分校報名，不重複建檔）。
 * 基本資料任何分校的主任與行政都查得到；報名紀錄只回傳目前分校的。
 */
@Injectable()
export class StudentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly guardians: GuardiansService,
    private readonly audit: AuditService,
  ) {}

  // ───────────── 給其他模組使用 ─────────────

  /** 取得學生基本資料；不存在時丟出 404。可傳入目前的交易。 */
  async findById(id: string, db: Prisma.TransactionClient = this.prisma): Promise<StudentDto> {
    const s = await db.student.findUnique({ where: { id } });
    if (!s) throw notFound('找不到這位學生');
    return toStudentDto(s);
  }

  // ───────────── API ─────────────

  async list(branchId: string, query: StudentListQueryDto): Promise<Page<StudentDto>> {
    const where: Prisma.StudentWhereInput = {
      ...(query.active ? { active: true } : {}),
      ...(query.q
        ? {
            OR: [
              { name: { contains: query.q } },
              { code: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(query.phone ? { id: { in: await this.idsByPhone(query.phone) } } : {}),
      ...(query.enrollmentStatus
        ? { enrollments: { some: { branchId, status: query.enrollmentStatus } } }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.student.findMany({ where, orderBy: { code: 'asc' }, ...pageArgs(query) }),
      this.prisma.student.count({ where }),
    ]);
    return toPage(rows.map(toStudentDto), total, query);
  }

  async get(branchId: string, id: string): Promise<StudentDetailDto> {
    const s = await this.prisma.student.findUnique({
      where: { id },
      include: {
        guardians: {
          include: { guardian: true },
          orderBy: [{ isPrimary: 'desc' }, { guardianId: 'asc' }],
        },
        // 報名只看目前分校的
        enrollments: {
          where: { branchId },
          include: { class: { select: { code: true, name: true } } },
          orderBy: { enrolledAt: 'desc' },
        },
      },
    });
    if (!s) throw notFound('找不到這位學生');
    return {
      ...toStudentDto(s),
      guardians: s.guardians.map((sg) => ({
        guardianId: sg.guardianId,
        name: sg.guardian.name,
        phone: sg.guardian.phone,
        email: sg.guardian.email,
        lineId: sg.guardian.lineId,
        relation: sg.relation,
        isPrimary: sg.isPrimary,
      })),
      enrollments: s.enrollments.map((e) => ({
        id: e.id,
        classId: e.classId,
        classCode: e.class.code,
        className: e.class.name,
        status: e.status as EnrollmentStatus,
        enrolledAt: e.enrolledAt.toISOString(),
      })),
    };
  }

  /** 姓名相同、且學生或家長電話相同的既有學生（可能是重複建檔）。 */
  async findDuplicates(
    name: string,
    phones: string[],
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<DuplicateCandidateDto[]> {
    const digits = [...new Set(phones.map(phoneDigits).filter((p) => p.length > 0))];
    if (digits.length === 0) return [];
    return db.$queryRaw<DuplicateCandidateDto[]>`
      SELECT DISTINCT s.id, s.code, s.name
      FROM students s
      LEFT JOIN student_guardians sg ON sg."studentId" = s.id
      LEFT JOIN guardians g ON g.id = sg."guardianId"
      WHERE s.name = ${name.trim()}
        AND (${Prisma.raw(PHONE_DIGITS_SQL('g.phone'))} = ANY(${digits}::text[])
          OR ${Prisma.raw(PHONE_DIGITS_SQL('s.phone'))} = ANY(${digits}::text[]))
      ORDER BY s.code`;
  }

  create(dto: CreateStudentDto): Promise<StudentDto> {
    const inputs = dto.guardians ?? [];
    if (inputs.filter((g) => g.isPrimary).length > 1) {
      throw new UnprocessableEntityException({
        code: ErrorCode.CONSTRAINT_VIOLATION,
        message: '主要聯絡人只能有一位',
      });
    }
    const ids = inputs.flatMap((g) => (g.guardianId ? [g.guardianId] : []));
    if (new Set(ids).size !== ids.length) {
      throw new UnprocessableEntityException({
        code: ErrorCode.CONSTRAINT_VIOLATION,
        message: '同一位家長重複指定',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      // 指定的既有家長必須存在；電話也拿來比對重複
      const existing = ids.length ? await tx.guardian.findMany({ where: { id: { in: ids } } }) : [];
      if (existing.length !== ids.length) throw notFound('找不到指定的家長');

      if (!dto.allowDuplicate) {
        const phones = [
          ...(dto.phone ? [dto.phone] : []),
          ...inputs.flatMap((g) => (g.phone ? [g.phone] : [])),
          ...existing.map((g) => g.phone),
        ];
        const candidates = await this.findDuplicates(dto.name, phones, tx);
        if (candidates.length > 0) {
          throw new ConflictException({
            code: ErrorCode.DUPLICATE,
            message: `可能已有這位學生（${candidates.map((c) => `${c.code} ${c.name}`).join('、')}），確認不是同一人後再建立`,
            details: { candidates },
          });
        }
      }

      const student = await tx.student.create({
        data: {
          code: dto.code ?? (await nextStudentCode(tx)),
          name: dto.name.trim(),
          birthDate: dto.birthDate ? toDbDate(dto.birthDate) : null,
          school: dto.school ?? null,
          grade: dto.grade ?? null,
          phone: dto.phone ?? null,
          note: dto.note ?? null,
        },
      });
      await this.audit.record(
        { action: 'create', entity: 'students', entityId: student.id, after: student },
        tx,
      );

      const hasPrimary = inputs.some((g) => g.isPrimary);
      for (const [i, input] of inputs.entries()) {
        const guardianId =
          input.guardianId ??
          (
            await this.guardians.createIn(tx, {
              name: input.name!,
              phone: input.phone!,
              email: input.email ?? null,
              lineId: input.lineId ?? null,
            })
          ).id;
        await this.link(tx, student.id, guardianId, {
          relation: input.relation,
          isPrimary: hasPrimary ? input.isPrimary === true : i === 0,
        });
      }
      return toStudentDto(student);
    });
  }

  update(id: string, dto: UpdateStudentDto): Promise<StudentDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.student.findUnique({ where: { id } });
      if (!before) throw notFound('找不到這位學生');
      const { birthDate, name, ...rest } = dto;
      const after = await tx.student.update({
        where: { id },
        data: {
          ...rest,
          ...(name !== undefined ? { name: name.trim() } : {}),
          ...(birthDate !== undefined ? { birthDate: birthDate ? toDbDate(birthDate) : null } : {}),
        },
      });
      await this.audit.record(
        {
          action: dto.active === false && before.active ? 'deactivate' : 'update',
          entity: 'students',
          entityId: id,
          before,
          after,
        },
        tx,
      );
      return toStudentDto(after);
    });
  }

  /** 停用學生（不實際刪除，報名與帳務仍會參照）。 */
  deactivate(id: string): Promise<StudentDto> {
    return this.update(id, { active: false });
  }

  /** 新增或更新學生與家長的關係。 */
  linkGuardian(studentId: string, guardianId: string, dto: LinkGuardianDto): Promise<void> {
    return this.prisma.$transaction(async (tx) => {
      if (!(await tx.student.findUnique({ where: { id: studentId }, select: { id: true } }))) {
        throw notFound('找不到這位學生');
      }
      if (!(await tx.guardian.findUnique({ where: { id: guardianId }, select: { id: true } }))) {
        throw notFound('找不到這位家長');
      }
      await this.link(tx, studentId, guardianId, dto);
    });
  }

  unlinkGuardian(studentId: string, guardianId: string): Promise<void> {
    return this.prisma.$transaction(async (tx) => {
      const key = { studentId_guardianId: { studentId, guardianId } };
      const before = await tx.studentGuardian.findUnique({ where: key });
      if (!before) throw notFound('這位家長沒有對應到這位學生');
      await tx.studentGuardian.delete({ where: key });
      await this.audit.record(
        {
          action: 'delete',
          entity: 'student_guardians',
          entityId: `${studentId}:${guardianId}`,
          before,
        },
        tx,
      );
    });
  }

  private async link(
    tx: Prisma.TransactionClient,
    studentId: string,
    guardianId: string,
    dto: LinkGuardianDto,
  ) {
    // 鎖住學生，同一位學生的家長關係依序變更，並行設定主要聯絡人時不會出現兩位
    await tx.$queryRaw`SELECT id FROM students WHERE id = ${studentId} FOR UPDATE`;
    const key = { studentId_guardianId: { studentId, guardianId } };
    const before = await tx.studentGuardian.findUnique({ where: key });
    // 主要聯絡人只有一位：設定新的主要聯絡人時，取消其他家長的
    if (dto.isPrimary) {
      await tx.studentGuardian.updateMany({
        where: { studentId, guardianId: { not: guardianId }, isPrimary: true },
        data: { isPrimary: false },
      });
    }
    const after = await tx.studentGuardian.upsert({
      where: key,
      create: { studentId, guardianId, relation: dto.relation, isPrimary: dto.isPrimary ?? false },
      update: {
        relation: dto.relation,
        ...(dto.isPrimary !== undefined ? { isPrimary: dto.isPrimary } : {}),
      },
    });
    await this.audit.record(
      {
        action: before ? 'update' : 'create',
        entity: 'student_guardians',
        entityId: `${studentId}:${guardianId}`,
        before: before ?? undefined,
        after,
      },
      tx,
    );
  }

  /** 學生本人或家長的電話部分符合（只比對數字）。 */
  private async idsByPhone(phone: string): Promise<string[]> {
    const digits = phoneDigits(phone);
    if (digits.length === 0) return []; // 沒有數字時不可變成 LIKE '%%' 比對全部
    const pattern = `%${digits}%`;
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT s.id FROM students s
      WHERE ${Prisma.raw(PHONE_DIGITS_SQL('s.phone'))} LIKE ${pattern}
      UNION
      SELECT sg."studentId" FROM student_guardians sg
      JOIN guardians g ON g.id = sg."guardianId"
      WHERE ${Prisma.raw(PHONE_DIGITS_SQL('g.phone'))} LIKE ${pattern}`;
    return rows.map((r) => r.id);
  }
}

function toStudentDto(s: Student): StudentDto {
  return {
    id: s.id,
    code: s.code,
    name: s.name,
    birthDate: s.birthDate ? fromDbDate(s.birthDate) : null,
    school: s.school,
    grade: s.grade,
    phone: s.phone,
    note: s.note,
    active: s.active,
  };
}
