import { Injectable, OnModuleInit } from '@nestjs/common';
import { toTaipeiDateString } from '@erp/shared';
import { JobsService } from '../common/notifications/jobs.service';
import { NotificationsService } from '../common/notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

/**
 * 每年 4 月與 12 月提醒團隊負責人設定下學期書單（站內通知與 Email，每月只發一次）。
 * 4 月 → 當年秋季（F），12 月 → 隔年春季（S）。
 */
@Injectable()
export class BookListReminderJob implements OnModuleInit {
  static readonly NAME = 'book-list-reminder';

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    this.jobs.register({
      name: BookListReminderJob.NAME,
      intervalMs: 60 * 60_000,
      run: (now) => this.run(now),
    });
  }

  async run(now: Date): Promise<number> {
    const [y, m] = toTaipeiDateString(now).split('-').map(Number) as [number, number];
    const term = m === 4 ? `${y}F` : m === 12 ? `${y + 1}S` : null;
    if (!term) return 0;
    const teams = await this.prisma.team.findMany({
      where: { active: true, leaderId: { not: null } },
      select: { id: true, name: true, leaderId: true },
    });
    let sent = 0;
    for (const team of teams) {
      sent += await this.prisma.$transaction((tx) =>
        this.notifications.notify(tx, {
          userIds: [team.leaderId!],
          kind: 'book_list.reminder',
          title: `請設定 ${term} 書單`,
          body: `${team.name}：請在月底前設定 ${term} 各年級的書單，分校才能叫書。`,
          link: `/team/books?term=${term}`,
          email: true,
          dedupeKey: `book-list:${term}:${team.id}`,
        }),
      );
    }
    return sent;
  }
}
