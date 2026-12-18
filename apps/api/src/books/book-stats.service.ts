import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { BookStatsRowDto, TeamBookStatsRowDto } from './books.dto';

/** 書務統計：總部看各分校叫書與發書量；團隊負責人看各講師叫書量。 */
@Injectable()
export class BookStatsService {
  constructor(private readonly prisma: PrismaService) {}

  async byBranch(term: string): Promise<BookStatsRowDto[]> {
    const [lines, issued] = await Promise.all([
      this.prisma.bookOrderLine.findMany({
        where: { book: { term }, order: { status: 'DELIVERED' } },
        select: {
          quantity: true,
          bookId: true,
          order: { select: { branchId: true, kind: true } },
        },
      }),
      this.prisma.bookMovement.groupBy({
        by: ['branchId', 'bookId'],
        where: { kind: 'ISSUED', book: { term } },
        _sum: { quantity: true },
      }),
    ]);
    const rows = new Map<
      string,
      { branchId: string; bookId: string; initial: number; restock: number; issued: number }
    >();
    const row = (branchId: string, bookId: string) => {
      const key = `${branchId}:${bookId}`;
      let r = rows.get(key);
      if (!r) rows.set(key, (r = { branchId, bookId, initial: 0, restock: 0, issued: 0 }));
      return r;
    };
    for (const l of lines) {
      const r = row(l.order.branchId, l.bookId);
      if (l.order.kind === 'INITIAL') r.initial += l.quantity;
      else r.restock += l.quantity;
    }
    for (const i of issued) row(i.branchId, i.bookId).issued += i._sum.quantity ?? 0;

    const [branches, books] = await Promise.all([
      this.prisma.branch.findMany({
        where: { id: { in: [...new Set([...rows.values()].map((r) => r.branchId))] } },
        select: { id: true, name: true, code: true },
      }),
      this.prisma.book.findMany({
        where: { id: { in: [...new Set([...rows.values()].map((r) => r.bookId))] } },
        select: { id: true, title: true, grade: true, team: { select: { name: true } } },
      }),
    ]);
    const branchById = new Map(branches.map((b) => [b.id, b]));
    const bookById = new Map(books.map((b) => [b.id, b]));
    return [...rows.values()]
      .map((r) => {
        const b = bookById.get(r.bookId)!;
        return {
          ...r,
          branchName: branchById.get(r.branchId)!.name,
          title: b.title,
          grade: b.grade,
          teamName: b.team.name,
          code: branchById.get(r.branchId)!.code,
        };
      })
      .sort(
        (a, b) =>
          a.code.localeCompare(b.code) || a.grade - b.grade || a.title.localeCompare(b.title),
      )
      .map(({ code: _code, ...r }) => r);
  }

  async byTeacher(teamId: string, term: string): Promise<TeamBookStatsRowDto[]> {
    const lines = await this.prisma.bookOrderLine.findMany({
      where: { book: { teamId, term }, order: { status: { not: 'CANCELLED' } } },
      select: {
        quantity: true,
        book: { select: { id: true, title: true, grade: true } },
        order: { select: { kind: true, teacher: { select: { id: true, name: true } } } },
      },
    });
    const rows = new Map<string, TeamBookStatsRowDto>();
    for (const l of lines) {
      const teacher = l.order.teacher;
      const key = `${teacher?.id ?? '-'}:${l.book.id}`;
      let r = rows.get(key);
      if (!r) {
        r = {
          teacherId: teacher?.id ?? null,
          teacherName: teacher?.name ?? '分校',
          bookId: l.book.id,
          title: l.book.title,
          grade: l.book.grade,
          initial: 0,
          restock: 0,
        };
        rows.set(key, r);
      }
      if (l.order.kind === 'INITIAL') r.initial += l.quantity;
      else r.restock += l.quantity;
    }
    return [...rows.values()].sort(
      (a, b) =>
        a.teacherName.localeCompare(b.teacherName) ||
        a.grade - b.grade ||
        a.title.localeCompare(b.title),
    );
  }
}
