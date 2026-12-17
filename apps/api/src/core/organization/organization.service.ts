import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import type { Prisma } from '@erp/db';
import { ErrorCode, type SchoolLevel } from '@erp/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { notFound } from '../shared/not-found';
import type {
  BrandDto,
  CreateAreaDto,
  CreateBrandDto,
  CreateRegionDto,
  CreateTeamDto,
  RegionDto,
  AreaDto,
  TeamDto,
  TeamListQueryDto,
  TeamSummaryDto,
  UpdateAreaDto,
  UpdateBrandDto,
  UpdateRegionDto,
  UpdateTeamDto,
} from './organization.dto';

const SCHOOL_LEVEL_LABELS: Record<SchoolLevel, string> = { JUNIOR: '國中', SENIOR: '高中' };

const teamInclude = {
  region: { select: { name: true } },
  leader: { select: { id: true, name: true, email: true } },
  _count: { select: { members: true } },
} satisfies Prisma.TeamInclude;
type TeamRow = Prisma.TeamGetPayload<{ include: typeof teamInclude }>;

const teamDetailInclude = {
  ...teamInclude,
  members: {
    include: {
      teacher: { select: { id: true, name: true, stageName: true, subject: true, active: true } },
    },
    orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
  },
} satisfies Prisma.TeamInclude;
type TeamDetailRow = Prisma.TeamGetPayload<{ include: typeof teamDetailInclude }>;

/**
 * 組織：品牌、區域、縣市區、團隊與團隊成員。管理限總部；團隊負責人可檢視自己的團隊。
 * 分校歸屬品牌與縣市區的設定在分校 API（BranchesService）。
 */
@Injectable()
export class OrganizationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ───────────── 品牌 ─────────────

  brands(): Promise<BrandDto[]> {
    return this.prisma.brand.findMany({
      select: { id: true, name: true, active: true },
      orderBy: { name: 'asc' },
    });
  }

  createBrand(dto: CreateBrandDto): Promise<BrandDto> {
    return this.prisma.$transaction(async (tx) => {
      const brand = await tx.brand.create({ data: dto });
      await this.audit.record(
        { action: 'create', entity: 'brands', entityId: brand.id, after: brand },
        tx,
      );
      return { id: brand.id, name: brand.name, active: brand.active };
    });
  }

  updateBrand(id: string, dto: UpdateBrandDto): Promise<BrandDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.brand.findUnique({ where: { id } });
      if (!before) throw notFound('找不到這個品牌');
      const after = await tx.brand.update({ where: { id }, data: dto });
      await this.audit.record(
        { action: 'update', entity: 'brands', entityId: id, before, after },
        tx,
      );
      return { id: after.id, name: after.name, active: after.active };
    });
  }

  // ───────────── 區域與縣市區 ─────────────

  async regions(): Promise<RegionDto[]> {
    const rows = await this.prisma.region.findMany({
      include: { areas: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] } },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      sortOrder: r.sortOrder,
      areas: r.areas.map(toAreaDto),
    }));
  }

  createRegion(dto: CreateRegionDto): Promise<RegionDto> {
    return this.prisma.$transaction(async (tx) => {
      const region = await tx.region.create({ data: dto });
      await this.audit.record(
        { action: 'create', entity: 'regions', entityId: region.id, after: region },
        tx,
      );
      return { id: region.id, name: region.name, sortOrder: region.sortOrder, areas: [] };
    });
  }

  updateRegion(id: string, dto: UpdateRegionDto): Promise<RegionDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.region.findUnique({ where: { id } });
      if (!before) throw notFound('找不到這個區域');
      const after = await tx.region.update({
        where: { id },
        data: dto,
        include: { areas: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] } },
      });
      const { areas, ...region } = after;
      await this.audit.record(
        { action: 'update', entity: 'regions', entityId: id, before, after: region },
        tx,
      );
      return { id, name: region.name, sortOrder: region.sortOrder, areas: areas.map(toAreaDto) };
    });
  }

  createArea(dto: CreateAreaDto): Promise<AreaDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.requireRegion(tx, dto.regionId);
      const area = await tx.area.create({ data: dto });
      await this.audit.record(
        { action: 'create', entity: 'areas', entityId: area.id, after: area },
        tx,
      );
      return toAreaDto(area);
    });
  }

  updateArea(id: string, dto: UpdateAreaDto): Promise<AreaDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.area.findUnique({ where: { id } });
      if (!before) throw notFound('找不到這個縣市區');
      if (dto.regionId) await this.requireRegion(tx, dto.regionId);
      const after = await tx.area.update({ where: { id }, data: dto });
      await this.audit.record(
        { action: 'update', entity: 'areas', entityId: id, before, after },
        tx,
      );
      return toAreaDto(after);
    });
  }

  // ───────────── 團隊 ─────────────

  async teams(query: TeamListQueryDto): Promise<TeamSummaryDto[]> {
    const rows = await this.prisma.team.findMany({
      where: {
        ...(query.active ? { active: true } : {}),
        ...(query.regionId ? { regionId: query.regionId } : {}),
        ...(query.schoolLevel ? { schoolLevel: query.schoolLevel } : {}),
      },
      include: teamInclude,
      orderBy: [{ region: { sortOrder: 'asc' } }, { schoolLevel: 'asc' }, { subject: 'asc' }],
    });
    return rows.map(toTeamSummary);
  }

  /** 使用者負責的啟用中團隊（前端用來做團隊切換）；總部回傳所有啟用中的團隊。 */
  async myTeams(userId: string, isHq: boolean): Promise<TeamSummaryDto[]> {
    const rows = await this.prisma.team.findMany({
      where: { active: true, ...(isHq ? {} : { leaderId: userId }) },
      include: teamInclude,
      orderBy: [{ region: { sortOrder: 'asc' } }, { schoolLevel: 'asc' }, { subject: 'asc' }],
    });
    return rows.map(toTeamSummary);
  }

  async team(id: string): Promise<TeamDto> {
    return toTeamDto(await this.findTeam(this.prisma, id));
  }

  createTeam(dto: CreateTeamDto): Promise<TeamDto> {
    return this.prisma.$transaction(async (tx) => {
      const region = await this.requireRegion(tx, dto.regionId);
      if (dto.leaderId) await this.ensureLeaderRole(tx, dto.leaderId);
      const team = await tx.team.create({
        data: {
          regionId: dto.regionId,
          schoolLevel: dto.schoolLevel,
          subject: dto.subject,
          name: dto.name ?? `${region.name}${SCHOOL_LEVEL_LABELS[dto.schoolLevel]}${dto.subject}`,
          email: dto.email ?? null,
          leaderId: dto.leaderId ?? null,
        },
      });
      await this.audit.record(
        { action: 'create', entity: 'teams', entityId: team.id, after: team },
        tx,
      );
      return toTeamDto(await this.findTeam(tx, team.id));
    });
  }

  updateTeam(id: string, dto: UpdateTeamDto): Promise<TeamDto> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.team.findUnique({ where: { id } });
      if (!before) throw notFound('找不到這個團隊');
      if (dto.regionId) await this.requireRegion(tx, dto.regionId);
      if (dto.leaderId) await this.ensureLeaderRole(tx, dto.leaderId);
      const after = await tx.team.update({ where: { id }, data: dto });
      await this.audit.record(
        { action: 'update', entity: 'teams', entityId: id, before, after },
        tx,
      );
      return toTeamDto(await this.findTeam(tx, id));
    });
  }

  /**
   * 加入或更新團隊成員。設為主要團隊時，老師原本的主要團隊改為兼任
   * （資料庫的 team_members_one_primary 保證每位老師最多一個主要團隊）。
   */
  setMember(teamId: string, teacherId: string, isPrimary = true): Promise<TeamDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.findTeam(tx, teamId);
      const teacher = await tx.teacher.findUnique({
        where: { id: teacherId },
        select: { id: true },
      });
      if (!teacher) throw notFound('找不到這位老師');
      if (isPrimary) {
        await tx.teamMember.updateMany({
          where: { teacherId, isPrimary: true, NOT: { teamId } },
          data: { isPrimary: false },
        });
      }
      const member = await tx.teamMember.upsert({
        where: { teamId_teacherId: { teamId, teacherId } },
        create: { teamId, teacherId, isPrimary },
        update: { isPrimary },
      });
      await this.audit.record(
        { action: 'set-member', entity: 'teams', entityId: teamId, after: member },
        tx,
      );
      return toTeamDto(await this.findTeam(tx, teamId));
    });
  }

  removeMember(teamId: string, teacherId: string): Promise<TeamDto> {
    return this.prisma.$transaction(async (tx) => {
      const member = await tx.teamMember.findUnique({
        where: { teamId_teacherId: { teamId, teacherId } },
      });
      if (!member) throw notFound('這位老師不在這個團隊');
      await tx.teamMember.delete({ where: { id: member.id } });
      await this.audit.record(
        { action: 'remove-member', entity: 'teams', entityId: teamId, before: member },
        tx,
      );
      return toTeamDto(await this.findTeam(tx, teamId));
    });
  }

  // ───────────── 內部 ─────────────

  private async requireRegion(tx: Prisma.TransactionClient, id: string) {
    const region = await tx.region.findUnique({ where: { id } });
    if (!region) {
      throw new UnprocessableEntityException({
        code: ErrorCode.VALIDATION_FAILED,
        message: '找不到指定的區域',
      });
    }
    return region;
  }

  /** 團隊負責人必須是啟用中的使用者；沒有 TEAM_LEADER 角色時自動加上。 */
  private async ensureLeaderRole(tx: Prisma.TransactionClient, userId: string) {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { active: true } });
    if (!user?.active) {
      throw new UnprocessableEntityException({
        code: ErrorCode.VALIDATION_FAILED,
        message: '團隊負責人必須是啟用中的使用者',
      });
    }
    const has = await tx.userBranchRole.findFirst({
      where: { userId, role: 'TEAM_LEADER', branchId: null },
    });
    if (!has) {
      const role = await tx.userBranchRole.create({
        data: { userId, role: 'TEAM_LEADER', branchId: null },
      });
      await this.audit.record(
        { action: 'add-role', entity: 'users', entityId: userId, after: role },
        tx,
      );
    }
  }

  private async findTeam(db: Prisma.TransactionClient, id: string): Promise<TeamDetailRow> {
    const team = await db.team.findUnique({ where: { id }, include: teamDetailInclude });
    if (!team) throw notFound('找不到這個團隊');
    return team;
  }
}

function toAreaDto(a: { id: string; regionId: string; name: string; sortOrder: number }): AreaDto {
  return { id: a.id, regionId: a.regionId, name: a.name, sortOrder: a.sortOrder };
}

function toTeamSummary(t: TeamRow): TeamSummaryDto {
  return {
    id: t.id,
    regionId: t.regionId,
    regionName: t.region.name,
    schoolLevel: t.schoolLevel,
    subject: t.subject,
    name: t.name,
    email: t.email,
    leader: t.leader,
    active: t.active,
    memberCount: t._count.members,
  };
}

function toTeamDto(t: TeamDetailRow): TeamDto {
  return {
    ...toTeamSummary(t),
    members: t.members.map((m) => ({
      teacherId: m.teacher.id,
      name: m.teacher.name,
      stageName: m.teacher.stageName,
      subject: m.teacher.subject,
      isPrimary: m.isPrimary,
      active: m.teacher.active,
    })),
  };
}
