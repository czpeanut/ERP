import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Prisma } from '@erp/db';
import { ErrorCode, isGlobalRole, Role } from '@erp/shared';
import { type Page, pageArgs, toPage } from '../../common/http/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { hashPassword, verifyPassword } from '../auth/password';
import { SessionsService } from '../auth/sessions.service';
import { notFound } from '../shared/not-found';
import {
  BRANCH_ASSIGNABLE_ROLES,
  type CreateBranchUserDto,
  type CreateUserDto,
  type RoleAssignmentDto,
  type UpdateUserDto,
  type UserDto,
  type UserListQueryDto,
} from './users.dto';

const withRoles = {
  roles: {
    include: { branch: { select: { name: true } } },
    orderBy: [{ branchId: 'asc' }, { role: 'asc' }],
  },
} as const satisfies Prisma.UserInclude;
type UserWithRoles = Prisma.UserGetPayload<{ include: typeof withRoles }>;

/**
 * 使用者與分校角色。
 * - 總部：新增／停用使用者、設定密碼、指派任一分校的任一角色。
 * - 分校主任：只能在自己的分校（@CurrentBranch）指派 STAFF、TEACHER。
 * 停用帳號、重設密碼時撤銷該使用者所有 Session。
 * 稽核日誌中的密碼雜湊由 AuditService 自動移除。
 */
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
  ) {}

  // ───────────── 總部 ─────────────

  async list(query: UserListQueryDto, branchId?: string): Promise<Page<UserDto>> {
    const where: Prisma.UserWhereInput = {
      ...(query.active ? { active: true } : {}),
      ...(branchId ? { roles: { some: { branchId } } } : {}),
      ...(query.q
        ? {
            OR: [
              { name: { contains: query.q } },
              { email: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        include: withRoles,
        orderBy: { email: 'asc' },
        ...pageArgs(query),
      }),
      this.prisma.user.count({ where }),
    ]);
    return toPage(
      rows.map((u) => toUserDto(u, branchId)),
      total,
      query,
    );
  }

  async get(id: string): Promise<UserDto> {
    return toUserDto(await this.find(this.prisma, id));
  }

  create(dto: CreateUserDto): Promise<UserDto> {
    const roles = dto.roles ?? [];
    roles.forEach(assertRoleScope);
    return this.prisma.$transaction(async (tx) => {
      await this.assertEmailFree(tx, dto.email);
      const user = await tx.user.create({
        data: {
          email: dto.email.trim(),
          name: dto.name,
          passwordHash: dto.password ? await hashPassword(dto.password) : null,
        },
      });
      await this.audit.record(
        { action: 'create', entity: 'users', entityId: user.id, after: user },
        tx,
      );
      for (const r of dedupeRoles(roles))
        await this.addRole(tx, user.id, r.branchId ?? null, r.role);
      return toUserDto(await this.find(tx, user.id));
    });
  }

  update(actorId: string, id: string, dto: UpdateUserDto): Promise<UserDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.find(tx, id);
      if (dto.active === false && id === actorId) {
        throw new UnprocessableEntityException({
          code: ErrorCode.CONSTRAINT_VIOLATION,
          message: '不能停用自己的帳號',
        });
      }
      if (dto.email !== undefined && dto.email.toLowerCase() !== before.email.toLowerCase()) {
        await this.assertEmailFree(tx, dto.email);
      }
      await tx.user.update({
        where: { id },
        data: { ...dto, ...(dto.email ? { email: dto.email.trim() } : {}) },
      });
      const deactivated = dto.active === false && before.active;
      if (deactivated) await this.sessions.revokeAllForUser(id, tx);
      const after = await this.find(tx, id);
      await this.audit.record(
        {
          action: deactivated ? 'deactivate' : 'update',
          entity: 'users',
          entityId: id,
          before: before,
          after: after,
        },
        tx,
      );
      return toUserDto(after);
    });
  }

  /** 總部重設密碼：撤銷所有 Session、解除鎖定。 */
  setPassword(id: string, password: string): Promise<void> {
    return this.prisma.$transaction(async (tx) => {
      await this.find(tx, id);
      await this.writePassword(tx, id, password);
      await this.audit.record({ action: 'set-password', entity: 'users', entityId: id }, tx);
    });
  }

  assignRole(userId: string, dto: RoleAssignmentDto): Promise<UserDto> {
    assertRoleScope(dto);
    return this.prisma.$transaction(async (tx) => {
      await this.find(tx, userId);
      await this.addRole(tx, userId, dto.branchId ?? null, dto.role);
      return toUserDto(await this.find(tx, userId));
    });
  }

  removeRole(actorId: string, userId: string, roleId: string): Promise<UserDto> {
    return this.prisma.$transaction(async (tx) => {
      const role = await tx.userBranchRole.findFirst({ where: { id: roleId, userId } });
      if (!role) throw notFound('找不到這個角色');
      if (role.role === Role.HQ_ADMIN && userId === actorId) {
        throw new UnprocessableEntityException({
          code: ErrorCode.CONSTRAINT_VIOLATION,
          message: '不能移除自己的總部管理者角色',
        });
      }
      await this.deleteRole(tx, role);
      return toUserDto(await this.find(tx, userId));
    });
  }

  // ───────────── 分校主任 ─────────────

  /** 在目前分校新增帳號並指派 STAFF 或 TEACHER。 */
  createBranchUser(branchId: string, dto: CreateBranchUserDto): Promise<UserDto> {
    assertBranchAssignable(dto.role);
    return this.prisma.$transaction(async (tx) => {
      await this.assertEmailFree(tx, dto.email);
      const user = await tx.user.create({
        data: {
          email: dto.email.trim(),
          name: dto.name,
          passwordHash: await hashPassword(dto.password),
        },
      });
      await this.audit.record(
        { action: 'create', entity: 'users', entityId: user.id, after: user, branchId },
        tx,
      );
      await this.addRole(tx, user.id, branchId, dto.role);
      return toUserDto(await this.find(tx, user.id), branchId);
    });
  }

  /** 在目前分校指派 STAFF 或 TEACHER 給既有帳號。 */
  assignBranchRole(branchId: string, userId: string, role: string): Promise<UserDto> {
    assertBranchAssignable(role);
    return this.prisma.$transaction(async (tx) => {
      const user = await this.find(tx, userId);
      if (!user.active) {
        throw new UnprocessableEntityException({
          code: ErrorCode.CONSTRAINT_VIOLATION,
          message: '帳號已停用',
        });
      }
      await this.addRole(tx, userId, branchId, role);
      return toUserDto(await this.find(tx, userId), branchId);
    });
  }

  /** 移除目前分校的 STAFF 或 TEACHER 角色。 */
  removeBranchRole(branchId: string, userId: string, role: string): Promise<UserDto> {
    assertBranchAssignable(role);
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.userBranchRole.findFirst({ where: { userId, branchId, role } });
      if (!found) throw notFound('這個帳號在本分校沒有這個角色');
      await this.deleteRole(tx, found);
      return toUserDto(await this.find(tx, userId), branchId);
    });
  }

  /**
   * 分校主任重設密碼：只限「所有角色都是本分校的 STAFF／TEACHER」的帳號，
   * 避免藉此取得其他分校或主任、總部帳號。
   */
  setBranchUserPassword(branchId: string, userId: string, password: string): Promise<void> {
    return this.prisma.$transaction(async (tx) => {
      const user = await this.find(tx, userId);
      const onlyHere =
        user.roles.length > 0 &&
        user.roles.every((r) => r.branchId === branchId && isBranchAssignable(r.role));
      if (!onlyHere) {
        throw new ForbiddenException({
          code: ErrorCode.FORBIDDEN,
          message: '只能重設僅屬於本分校行政或老師的帳號密碼，其他帳號請洽總部',
        });
      }
      await this.writePassword(tx, userId, password);
      await this.audit.record(
        { action: 'set-password', entity: 'users', entityId: userId, branchId },
        tx,
      );
    });
  }

  // ───────────── 本人 ─────────────

  /** 使用者自己改密碼；其他已登入的 Session 一併失效（目前這個也要重新登入）。 */
  changeOwnPassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    return this.prisma.$transaction(async (tx) => {
      const user = await this.find(tx, userId);
      if (!user.passwordHash || !(await verifyPassword(user.passwordHash, currentPassword))) {
        throw new UnauthorizedException({
          code: ErrorCode.UNAUTHENTICATED,
          message: '目前的密碼不正確',
        });
      }
      await this.writePassword(tx, userId, newPassword);
      await this.audit.record({ action: 'change-password', entity: 'users', entityId: userId }, tx);
    });
  }

  // ───────────── 內部 ─────────────

  private async writePassword(tx: Prisma.TransactionClient, userId: string, password: string) {
    await tx.user.update({
      where: { id: userId },
      data: {
        passwordHash: await hashPassword(password),
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });
    await this.sessions.revokeAllForUser(userId, tx);
  }

  private async addRole(
    tx: Prisma.TransactionClient,
    userId: string,
    branchId: string | null,
    role: Role,
  ) {
    if (branchId) {
      const branch = await tx.branch.findUnique({ where: { id: branchId }, select: { id: true } });
      if (!branch) throw notFound('找不到這個分校');
    }
    const exists = await tx.userBranchRole.findFirst({ where: { userId, branchId, role } });
    if (exists) {
      throw new ConflictException({
        code: ErrorCode.DUPLICATE,
        message: '這個帳號已經有這個角色',
        details: { roleId: exists.id },
      });
    }
    const created = await tx.userBranchRole.create({ data: { userId, branchId, role } });
    await this.audit.record(
      {
        action: 'create',
        entity: 'user_branch_roles',
        entityId: created.id,
        after: created,
        branchId,
      },
      tx,
    );
  }

  private async deleteRole(
    tx: Prisma.TransactionClient,
    role: { id: string; branchId: string | null },
  ) {
    const before = await tx.userBranchRole.delete({ where: { id: role.id } });
    await this.audit.record(
      {
        action: 'delete',
        entity: 'user_branch_roles',
        entityId: role.id,
        before,
        branchId: role.branchId,
      },
      tx,
    );
  }

  private async assertEmailFree(tx: Prisma.TransactionClient, email: string) {
    const taken = await tx.user.findFirst({
      where: { email: { equals: email.trim(), mode: 'insensitive' } },
      select: { id: true },
    });
    if (taken) {
      throw new ConflictException({ code: ErrorCode.DUPLICATE, message: '這個 email 已被使用' });
    }
  }

  private async find(db: Prisma.TransactionClient, id: string): Promise<UserWithRoles> {
    const user = await db.user.findUnique({ where: { id }, include: withRoles });
    if (!user) throw notFound('找不到這個帳號');
    return user;
  }
}

function isBranchAssignable(role: string): boolean {
  return (BRANCH_ASSIGNABLE_ROLES as readonly string[]).includes(role);
}

function assertBranchAssignable(role: string): asserts role is Role {
  if (!isBranchAssignable(role)) {
    throw new ForbiddenException({
      code: ErrorCode.FORBIDDEN,
      message: '分校主任只能指派行政（STAFF）或老師（TEACHER）角色',
    });
  }
}

/**
 * 總部管理者、團隊負責人、廠商不可指定分校，其他角色必須指定
 * （與資料庫的 user_branch_roles_branch_scope_chk 一致）。
 */
function assertRoleScope(r: RoleAssignmentDto) {
  const global = isGlobalRole(r.role);
  if (global ? r.branchId !== undefined : r.branchId === undefined) {
    throw new UnprocessableEntityException({
      code: ErrorCode.CONSTRAINT_VIOLATION,
      message: global ? `${ROLE_LABELS[r.role]}不可指定分校` : '分校角色必須指定分校（branchId）',
    });
  }
}

const ROLE_LABELS: Record<Role, string> = {
  HQ_ADMIN: '總部管理者',
  BRANCH_MANAGER: '分校主任',
  STAFF: '行政',
  TEACHER: '老師',
  GUARDIAN: '家長',
  REGION_MANAGER: '區主任',
  TEAM_LEADER: '團隊負責人',
  VENDOR: '廠商',
};

function dedupeRoles(roles: RoleAssignmentDto[]): RoleAssignmentDto[] {
  const seen = new Set<string>();
  return roles.filter((r) => {
    const key = `${r.branchId ?? ''}:${r.role}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** branchId 有值時只回傳該分校的角色（分校主任看不到帳號在其他分校的角色）。 */
function toUserDto(u: UserWithRoles, branchId?: string): UserDto {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    active: u.active,
    hasPassword: u.passwordHash !== null,
    lockedUntil: u.lockedUntil && u.lockedUntil > new Date() ? u.lockedUntil.toISOString() : null,
    roles: u.roles
      .filter((r) => !branchId || r.branchId === branchId)
      .map((r) => ({
        id: r.id,
        branchId: r.branchId,
        branchName: r.branch?.name ?? null,
        role: r.role as Role,
      })),
  };
}
