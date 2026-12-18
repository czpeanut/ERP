import { Injectable } from '@nestjs/common';
import type { Prisma } from '@erp/db';
import { PrismaService } from '../prisma/prisma.service';
import type { BookDto, BookListQueryDto, CreateBookDto, UpdateBookDto } from './books.dto';
import { notFound, unprocessable } from './errors';

export const bookInclude = {
  team: { select: { name: true } },
  vendor: { select: { name: true } },
} satisfies Prisma.BookInclude;
type BookRow = Prisma.BookGetPayload<{ include: typeof bookInclude }>;

/**
 * 書單（書務模組的根 service）。團隊負責人管理自己團隊的書單；分校叫書時看得到所屬地區團隊的書單。
 */
@Injectable()
export class BooksService {
  constructor(private readonly prisma: PrismaService) {}

  async listForTeam(teamId: string, q: BookListQueryDto): Promise<BookDto[]> {
    const rows = await this.prisma.book.findMany({
      where: { teamId, term: q.term, grade: q.grade },
      include: bookInclude,
      orderBy: [{ term: 'desc' }, { grade: 'asc' }, { title: 'asc' }],
    });
    return rows.map(toBookDto);
  }

  /** 分校可以叫的書：分校所屬地區的團隊書單（分校未設定縣市區時列出全部）。 */
  async listForBranch(branchId: string, q: BookListQueryDto): Promise<BookDto[]> {
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { area: { select: { regionId: true } } },
    });
    const regionId = branch?.area?.regionId;
    const rows = await this.prisma.book.findMany({
      where: {
        active: true,
        term: q.term,
        grade: q.grade,
        ...(regionId ? { team: { regionId } } : {}),
      },
      include: bookInclude,
      orderBy: [{ term: 'desc' }, { grade: 'asc' }, { title: 'asc' }],
    });
    return rows.map(toBookDto);
  }

  async create(teamId: string, dto: CreateBookDto): Promise<BookDto> {
    await this.assertVendor(dto.vendorId);
    const row = await this.prisma.book.create({
      data: {
        teamId,
        term: dto.term,
        grade: dto.grade,
        title: dto.title.trim(),
        vendorId: dto.vendorId,
        unitPrice: dto.unitPrice ?? null,
        coverUrl: dto.coverUrl ?? null,
        handoutUrl: dto.handoutUrl ?? null,
        note: dto.note ?? null,
      },
      include: bookInclude,
    });
    return toBookDto(row);
  }

  async update(teamId: string, id: string, dto: UpdateBookDto): Promise<BookDto> {
    const book = await this.prisma.book.findFirst({ where: { id, teamId }, select: { id: true } });
    if (!book) throw notFound('找不到這本書');
    if (dto.vendorId) await this.assertVendor(dto.vendorId);
    const row = await this.prisma.book.update({
      where: { id },
      data: {
        grade: dto.grade,
        title: dto.title?.trim(),
        vendorId: dto.vendorId,
        unitPrice: dto.unitPrice,
        coverUrl: dto.coverUrl,
        handoutUrl: dto.handoutUrl,
        note: dto.note,
        active: dto.active,
      },
      include: bookInclude,
    });
    return toBookDto(row);
  }

  /** 複製上一學期的書單到新學期（已存在同名同年級的書會略過）。 */
  async copyTerm(teamId: string, fromTerm: string, toTerm: string): Promise<BookDto[]> {
    const source = await this.prisma.book.findMany({
      where: { teamId, term: fromTerm, active: true },
    });
    for (const b of source) {
      await this.prisma.book.upsert({
        where: {
          teamId_term_grade_title: { teamId, term: toTerm, grade: b.grade, title: b.title },
        },
        update: {},
        create: {
          teamId,
          term: toTerm,
          grade: b.grade,
          title: b.title,
          vendorId: b.vendorId,
          unitPrice: b.unitPrice,
          coverUrl: b.coverUrl,
          handoutUrl: b.handoutUrl,
          note: b.note,
        },
      });
    }
    return this.listForTeam(teamId, { term: toTerm });
  }

  private async assertVendor(vendorId: string): Promise<void> {
    const v = await this.prisma.vendor.findFirst({ where: { id: vendorId, active: true } });
    if (!v) throw unprocessable('廠商不存在或已停用');
  }
}

export function toBookDto(b: BookRow): BookDto {
  return {
    id: b.id,
    teamId: b.teamId,
    teamName: b.team.name,
    term: b.term,
    grade: b.grade,
    title: b.title,
    vendorId: b.vendorId,
    vendorName: b.vendor.name,
    unitPrice: b.unitPrice,
    coverUrl: b.coverUrl,
    handoutUrl: b.handoutUrl,
    note: b.note,
    active: b.active,
  };
}
