import { Injectable } from '@nestjs/common';
import type { Prisma } from '@erp/db';
import { isHqAdmin, type AuthUser } from '../common/auth/auth-user';
import { NotificationsService } from '../common/notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreateTaskDto,
  MyTaskDto,
  SubmitTaskDto,
  TaskAssignmentDto,
  TaskDetailDto,
  TaskDto,
  TaskTargetsDto,
} from './ops.dto';
import {
  branchOfficeUserIds,
  conflict,
  forbidden,
  invalid,
  notFound,
  officeBranchIds,
  regionBranchIds,
} from './shared';

const assignmentInclude = {
  branch: { select: { name: true } },
  team: { select: { name: true } },
  user: { select: { name: true } },
  submittedBy: { select: { name: true } },
} satisfies Prisma.TaskAssignmentInclude;
type AssignmentRow = Prisma.TaskAssignmentGetPayload<{ include: typeof assignmentInclude }>;

const taskInclude = {
  createdBy: { select: { name: true } },
  assignments: { include: assignmentInclude, orderBy: { id: 'asc' } },
} satisfies Prisma.TaskInclude;
type TaskRow = Prisma.TaskGetPayload<{ include: typeof taskInclude }>;

/**
 * 任務分派：總部 → 分校或團隊；區主任 → 自己負責的分校；團隊負責人 → 自己團隊的講師。
 * 分校的任務由班主任或行政繳交；團隊的任務由團隊負責人繳交。
 */
@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /** 目前使用者可以指派的對象。 */
  async targets(user: AuthUser): Promise<TaskTargetsDto> {
    const hq = isHqAdmin(user);
    const regionBranches = regionBranchIds(user);
    const [branches, teams, ledTeams] = await Promise.all([
      hq || regionBranches.length
        ? this.prisma.branch.findMany({
            where: { active: true, ...(hq ? {} : { id: { in: regionBranches } }) },
            select: { id: true, name: true },
            orderBy: { code: 'asc' },
          })
        : [],
      hq
        ? this.prisma.team.findMany({
            where: { active: true },
            select: { id: true, name: true },
            orderBy: { name: 'asc' },
          })
        : [],
      this.prisma.team.findMany({
        where: { active: true, leaderId: user.id },
        select: {
          name: true,
          members: {
            where: { teacher: { active: true, userId: { not: null } } },
            select: { teacher: { select: { name: true, userId: true } } },
          },
        },
      }),
    ]);
    const teachers = new Map<string, { userId: string; name: string; teamName: string }>();
    for (const t of ledTeams) {
      for (const m of t.members) {
        const userId = m.teacher.userId!;
        if (!teachers.has(userId))
          teachers.set(userId, { userId, name: m.teacher.name, teamName: t.name });
      }
    }
    return {
      branches,
      teams,
      teachers: [...teachers.values()].sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  async create(user: AuthUser, dto: CreateTaskDto): Promise<TaskDto[]> {
    const branchIds = [...new Set(dto.branchIds ?? [])];
    const teamIds = [...new Set(dto.teamIds ?? [])];
    const userIds = [...new Set(dto.userIds ?? [])];
    if (branchIds.length + teamIds.length + userIds.length === 0) {
      throw invalid('請選擇至少一個負責對象');
    }
    const allowed = await this.targets(user);
    const ok = (ids: string[], set: string[]) => ids.every((id) => set.includes(id));
    if (
      !ok(
        branchIds,
        allowed.branches.map((b) => b.id),
      ) ||
      !ok(
        teamIds,
        allowed.teams.map((t) => t.id),
      ) ||
      !ok(
        userIds,
        allowed.teachers.map((t) => t.userId),
      )
    ) {
      throw forbidden('有負責對象不在你可以指派的範圍內');
    }
    const dueAts = [...new Set(dto.dueAts)].map((d) => new Date(d)).sort((a, b) => +a - +b);

    const created = await this.prisma.$transaction(async (tx) => {
      const ids: string[] = [];
      const officeUsers = await branchOfficeUserIds(tx, branchIds);
      const leaders = await tx.team.findMany({
        where: { id: { in: teamIds } },
        select: { leaderId: true },
      });
      // 團隊負責人在團隊頁面處理任務，其他人在「我的任務」
      const groups = [
        { userIds: [...officeUsers.values()].flat(), link: '/my-tasks' },
        { userIds: leaders.flatMap((l) => (l.leaderId ? [l.leaderId] : [])), link: '/team/tasks' },
        { userIds, link: '/my-tasks' },
      ];
      for (const dueAt of dueAts) {
        const task = await tx.task.create({
          data: {
            title: dto.title.trim(),
            description: dto.description ?? null,
            link: dto.link ?? null,
            dueAt,
            createdById: user.id,
            assignments: {
              create: [
                ...branchIds.map((branchId) => ({ branchId })),
                ...teamIds.map((teamId) => ({ teamId })),
                ...userIds.map((userId) => ({ userId })),
              ],
            },
          },
        });
        ids.push(task.id);
        for (const g of groups) {
          await this.notifications.notify(tx, {
            userIds: g.userIds,
            kind: 'task.assigned',
            title: `新任務：${task.title}`,
            body: `${user.name} 指派的任務，截止時間 ${formatTaipei(dueAt)}。${dto.description ? `\n${dto.description}` : ''}`,
            link: g.link,
            email: true,
          });
        }
      }
      return ids;
    });
    const rows = await this.prisma.task.findMany({
      where: { id: { in: created } },
      include: taskInclude,
      orderBy: { dueAt: 'asc' },
    });
    return rows.map(toTaskDto);
  }

  /** 我指派的任務（總部看全部）。 */
  async listAssignedBy(user: AuthUser, includeAll: boolean): Promise<TaskDto[]> {
    const rows = await this.prisma.task.findMany({
      where: includeAll && isHqAdmin(user) ? {} : { createdById: user.id },
      include: taskInclude,
      orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
      take: 500,
    });
    return rows.map(toTaskDto);
  }

  async get(user: AuthUser, id: string): Promise<TaskDetailDto> {
    const task = await this.prisma.task.findUnique({ where: { id }, include: taskInclude });
    if (!task || (task.createdById !== user.id && !isHqAdmin(user))) {
      throw notFound('找不到這個任務');
    }
    return { ...toTaskDto(task), assignments: task.assignments.map(toAssignmentDto) };
  }

  async cancel(user: AuthUser, id: string): Promise<TaskDetailDto> {
    await this.get(user, id);
    await this.prisma.task.update({ where: { id }, data: { cancelledAt: new Date() } });
    return this.get(user, id);
  }

  /** 我要負責的任務：自己的、我是班主任或行政的分校、我負責的團隊。依截止時間排序。 */
  async mine(user: AuthUser): Promise<MyTaskDto[]> {
    const rows = await this.prisma.taskAssignment.findMany({
      where: { ...this.assigneeWhere(user), task: { cancelledAt: null } },
      include: {
        ...assignmentInclude,
        task: { include: { createdBy: { select: { name: true } } } },
      },
      orderBy: [{ task: { dueAt: 'asc' } }, { id: 'asc' }],
      take: 500,
    });
    return rows.map((a) => ({
      assignmentId: a.id,
      taskId: a.taskId,
      title: a.task.title,
      description: a.task.description,
      link: a.task.link,
      dueAt: a.task.dueAt.toISOString(),
      assignedByName: a.task.createdBy.name,
      targetName: a.userId ? '我' : targetName(a),
      submittedAt: a.submittedAt?.toISOString() ?? null,
      submittedByName: a.submittedBy?.name ?? null,
      submissionNote: a.submissionNote,
      submissionLink: a.submissionLink,
    }));
  }

  async submit(user: AuthUser, assignmentId: string, dto: SubmitTaskDto): Promise<MyTaskDto> {
    const a = await this.myAssignment(user, assignmentId);
    if (a.submittedAt) throw conflict('這個任務已經繳交');
    await this.prisma.$transaction(async (tx) => {
      await tx.taskAssignment.update({
        where: { id: assignmentId },
        data: {
          submittedAt: new Date(),
          submittedById: user.id,
          submissionNote: dto.note ?? null,
          submissionLink: dto.link ?? null,
        },
      });
      await this.notifications.notify(tx, {
        userIds: [a.task.createdById],
        kind: 'task.submitted',
        title: `${targetName(a)} 已繳交：${a.task.title}`,
        body: dto.note ?? '已繳交',
        link: taskDetailLink(a),
      });
    });
    return (await this.mine(user)).find((m) => m.assignmentId === assignmentId)!;
  }

  async unsubmit(user: AuthUser, assignmentId: string): Promise<MyTaskDto> {
    const a = await this.myAssignment(user, assignmentId);
    if (!a.submittedAt) throw conflict('這個任務還沒有繳交');
    await this.prisma.taskAssignment.update({
      where: { id: assignmentId },
      data: { submittedAt: null, submittedById: null, submissionNote: null, submissionLink: null },
    });
    return (await this.mine(user)).find((m) => m.assignmentId === assignmentId)!;
  }

  private assigneeWhere(user: AuthUser): Prisma.TaskAssignmentWhereInput {
    return {
      OR: [
        { userId: user.id },
        { branchId: { in: officeBranchIds(user) } },
        { team: { leaderId: user.id } },
      ],
    };
  }

  private async myAssignment(user: AuthUser, id: string) {
    const a = await this.prisma.taskAssignment.findFirst({
      where: { id, ...this.assigneeWhere(user), task: { cancelledAt: null } },
      include: { ...assignmentInclude, task: true },
    });
    if (!a) throw notFound('找不到這個任務');
    return a;
  }
}

/** 指派給講師的任務是團隊負責人建立的，在團隊頁面查看。 */
export function taskDetailLink(a: { userId: string | null; taskId: string }): string {
  return a.userId ? `/team/tasks/${a.taskId}` : `/tasks/${a.taskId}`;
}

function targetName(a: AssignmentRow): string {
  return a.branch?.name ?? a.team?.name ?? a.user?.name ?? '—';
}

export function formatTaipei(d: Date): string {
  const t = new Date(d.getTime() + 8 * 3_600_000).toISOString();
  return `${t.slice(0, 10).replaceAll('-', '/')} ${t.slice(11, 16)}`;
}

function toAssignmentDto(a: AssignmentRow): TaskAssignmentDto {
  return {
    id: a.id,
    targetKind: a.branchId ? 'BRANCH' : a.teamId ? 'TEAM' : 'USER',
    targetName: targetName(a),
    submittedAt: a.submittedAt?.toISOString() ?? null,
    submittedByName: a.submittedBy?.name ?? null,
    submissionNote: a.submissionNote,
    submissionLink: a.submissionLink,
  };
}

function toTaskDto(t: TaskRow): TaskDto {
  return {
    id: t.id,
    title: t.title,
    description: t.description,
    link: t.link,
    dueAt: t.dueAt.toISOString(),
    createdByName: t.createdBy.name,
    cancelledAt: t.cancelledAt?.toISOString() ?? null,
    total: t.assignments.length,
    submitted: t.assignments.filter((a) => a.submittedAt).length,
    createdAt: t.createdAt.toISOString(),
  };
}
