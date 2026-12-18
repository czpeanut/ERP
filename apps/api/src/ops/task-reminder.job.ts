import { Injectable, OnModuleInit } from '@nestjs/common';
import { JobsService } from '../common/notifications/jobs.service';
import { NotificationsService } from '../common/notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { branchOfficeUserIds } from './shared';
import { formatTaipei, taskDetailLink } from './tasks.service';

const TWO_WEEKS_MS = 14 * 86_400_000;

/** 截止前兩週通知負責人；截止後仍未繳交，通知指派者。每個任務對象各只通知一次。 */
@Injectable()
export class TaskReminderJob implements OnModuleInit {
  static readonly NAME = 'task-reminders';

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    this.jobs.register({
      name: TaskReminderJob.NAME,
      intervalMs: 60 * 60_000,
      run: (now) => this.run(now),
    });
  }

  async run(now: Date): Promise<number> {
    const pending = await this.prisma.taskAssignment.findMany({
      where: {
        submittedAt: null,
        task: { cancelledAt: null, dueAt: { lte: new Date(now.getTime() + TWO_WEEKS_MS) } },
      },
      include: {
        task: true,
        branch: { select: { name: true } },
        team: { select: { name: true, leaderId: true } },
        user: { select: { name: true } },
      },
    });
    let sent = 0;
    for (const a of pending) {
      const overdue = a.task.dueAt <= now;
      sent += await this.prisma.$transaction(async (tx) => {
        if (overdue) {
          const who = a.branch?.name ?? a.team?.name ?? a.user?.name ?? '';
          return this.notifications.notify(tx, {
            userIds: [a.task.createdById],
            kind: 'task.overdue',
            title: `${who} 尚未繳交：${a.task.title}`,
            body: `截止時間 ${formatTaipei(a.task.dueAt)} 已過，${who} 還沒有繳交。`,
            link: taskDetailLink(a),
            email: true,
            dedupeKey: `task-overdue:${a.id}`,
          });
        }
        const userIds = a.userId
          ? [a.userId]
          : a.team
            ? a.team.leaderId
              ? [a.team.leaderId]
              : []
            : ((await branchOfficeUserIds(tx, [a.branchId!])).get(a.branchId!) ?? []);
        return this.notifications.notify(tx, {
          userIds,
          kind: 'task.due_soon',
          title: `任務即將截止：${a.task.title}`,
          body: `截止時間 ${formatTaipei(a.task.dueAt)}，請記得繳交。`,
          link: a.teamId ? '/team/tasks' : '/my-tasks',
          email: true,
          dedupeKey: `task-due:${a.id}`,
        });
      });
    }
    return sent;
  }
}
