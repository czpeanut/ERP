import { Injectable } from '@nestjs/common';
import { type Guardian, Prisma } from '@erp/db';
import { type Page, pageArgs, toPage } from '../../common/http/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { notFound } from '../shared/not-found';
import { PHONE_DIGITS_SQL, phoneDigits } from '../shared/phone';
import type {
  CreateGuardianDto,
  GuardianDetailDto,
  GuardianDto,
  GuardianListQueryDto,
  UpdateGuardianDto,
} from './guardians.dto';

/** 家長／緊急聯絡人（全公司共用）。一位家長可對應多位學生。 */
@Injectable()
export class GuardiansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: GuardianListQueryDto): Promise<Page<GuardianDto>> {
    const where: Prisma.GuardianWhereInput = {
      ...(query.q ? { name: { contains: query.q } } : {}),
      ...(query.phone ? { id: { in: await this.idsByPhone(query.phone) } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.guardian.findMany({
        where,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.guardian.count({ where }),
    ]);
    return toPage(rows.map(toGuardianDto), total, query);
  }

  async get(id: string): Promise<GuardianDetailDto> {
    const g = await this.prisma.guardian.findUnique({
      where: { id },
      include: {
        students: {
          include: { student: { select: { id: true, code: true, name: true } } },
          orderBy: { student: { code: 'asc' } },
        },
      },
    });
    if (!g) throw notFound('找不到這位家長');
    return {
      ...toGuardianDto(g),
      students: g.students.map((sg) => ({
        studentId: sg.student.id,
        code: sg.student.code,
        name: sg.student.name,
        relation: sg.relation,
        isPrimary: sg.isPrimary,
      })),
    };
  }

  create(dto: CreateGuardianDto): Promise<GuardianDto> {
    return this.prisma.$transaction((tx) => this.createIn(tx, dto));
  }

  /** 在既有交易中新增家長（建立學生時一併新增家長會用到）。 */
  async createIn(tx: Prisma.TransactionClient, dto: CreateGuardianDto): Promise<GuardianDto> {
    const g = await tx.guardian.create({
      data: {
        name: dto.name,
        phone: dto.phone,
        email: dto.email ?? null,
        lineId: dto.lineId ?? null,
      },
    });
    await this.audit.record(
      { action: 'create', entity: 'guardians', entityId: g.id, after: g },
      tx,
    );
    return toGuardianDto(g);
  }

  update(id: string, dto: UpdateGuardianDto): Promise<GuardianDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.guardian.findUnique({ where: { id } });
      if (!before) throw notFound('找不到這位家長');
      const after = await tx.guardian.update({ where: { id }, data: dto });
      await this.audit.record(
        { action: 'update', entity: 'guardians', entityId: id, before, after },
        tx,
      );
      return toGuardianDto(after);
    });
  }

  /** 電話（只比對數字、部分符合）對應的家長 ID。 */
  async idsByPhone(phone: string): Promise<string[]> {
    const digits = phoneDigits(phone);
    if (digits.length === 0) return []; // 沒有數字時不可變成 LIKE '%%' 比對全部
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM guardians
      WHERE ${Prisma.raw(PHONE_DIGITS_SQL('phone'))} LIKE ${`%${digits}%`}`;
    return rows.map((r) => r.id);
  }
}

export function toGuardianDto(g: Guardian): GuardianDto {
  return { id: g.id, name: g.name, phone: g.phone, email: g.email, lineId: g.lineId };
}
