import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@erp/db';
import { ErrorCode } from '@erp/shared';
import { PrismaService } from '../../prisma/prisma.service';
import type { NotificationDto, NotificationInboxDto } from './notifications.dto';

export interface NotifyInput {
  /** 收到站內通知的使用者 */
  userIds: string[];
  kind: string;
  title: string;
  body: string;
  /** 前端路徑 */
  link?: string;
  /** 同時寄 Email 給這些使用者（有設定信箱者） */
  email?: boolean;
  /** 額外寄信的信箱（例如廠商的聯絡信箱） */
  extraEmails?: string[];
  /**
   * 避免重複通知（例如排程提醒）。實際的鍵是 `${dedupeKey}:${userId}`；
   * 已發過的使用者會略過，也不會再寄信。
   */
  dedupeKey?: string;
}

const INBOX_SIZE = 30;

/**
 * 站內通知與 Email。在呼叫端的交易內寫入，交易回復時通知也不會送出；
 * Email 先寫入 email_outbox，由排程（EmailSenderJob）寄出。
 */
@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  /** 回傳實際收到站內通知的人數（dedupeKey 已發過的不算）。 */
  async notify(tx: Prisma.TransactionClient, input: NotifyInput): Promise<number> {
    const userIds = [...new Set(input.userIds)];
    const notified: string[] = [];
    for (const userId of userIds) {
      const dedupeKey = input.dedupeKey ? `${input.dedupeKey}:${userId}` : null;
      if (dedupeKey) {
        const exists = await tx.notification.findUnique({
          where: { dedupeKey },
          select: { id: true },
        });
        if (exists) continue;
      }
      await tx.notification.create({
        data: {
          userId,
          kind: input.kind,
          title: input.title,
          body: input.body,
          link: input.link ?? null,
          dedupeKey,
        },
      });
      notified.push(userId);
    }

    const emails = new Set<string>(input.extraEmails?.filter((e) => e.trim() !== '') ?? []);
    if (input.email && notified.length > 0) {
      const users = await tx.user.findMany({
        where: { id: { in: notified }, active: true },
        select: { email: true },
      });
      for (const u of users) if (u.email) emails.add(u.email);
    }
    if (input.dedupeKey && notified.length === 0) return 0;
    const body = input.link ? `${input.body}\n\n${appUrl()}${input.link}` : input.body;
    for (const to of emails) {
      await tx.emailOutbox.create({ data: { to, subject: `[補習班 ERP] ${input.title}`, body } });
    }
    return notified.length;
  }

  async inbox(userId: string): Promise<NotificationInboxDto> {
    const [unread, items] = await Promise.all([
      this.prisma.notification.count({ where: { userId, readAt: null } }),
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: INBOX_SIZE,
      }),
    ]);
    return { unread, items: items.map(toDto) };
  }

  async markRead(userId: string, id: string): Promise<NotificationDto> {
    const n = await this.prisma.notification.findFirst({ where: { id, userId } });
    if (!n) throw new NotFoundException({ code: ErrorCode.NOT_FOUND, message: '找不到這則通知' });
    if (n.readAt) return toDto(n);
    return toDto(
      await this.prisma.notification.update({ where: { id }, data: { readAt: new Date() } }),
    );
  }

  async markAllRead(userId: string): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
  }
}

function appUrl(): string {
  return (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '');
}

function toDto(n: {
  id: string;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  readAt: Date | null;
  createdAt: Date;
}): NotificationDto {
  return {
    id: n.id,
    kind: n.kind,
    title: n.title,
    body: n.body,
    link: n.link,
    readAt: n.readAt?.toISOString() ?? null,
    createdAt: n.createdAt.toISOString(),
  };
}
