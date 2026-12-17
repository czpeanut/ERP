import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  Authenticated,
  CurrentTeam,
  CurrentUser,
  HqOnly,
  TeamScoped,
} from '../../common/auth/access.decorators';
import { type AuthUser, isHqAdmin } from '../../common/auth/auth-user';
import {
  AreaDto,
  BrandDto,
  CreateAreaDto,
  CreateBrandDto,
  CreateRegionDto,
  CreateTeamDto,
  RegionDto,
  SetTeamMemberDto,
  TeamDto,
  TeamListQueryDto,
  TeamSummaryDto,
  UpdateAreaDto,
  UpdateBrandDto,
  UpdateRegionDto,
  UpdateTeamDto,
} from './organization.dto';
import { OrganizationService } from './organization.service';

/**
 * 組織：品牌、區域、縣市區、團隊。列表給所有登入者（下拉選單用），新增與修改限總部。
 * 注意路由順序：`teams/current` 必須宣告在 `teams/:id` 之前。
 */
@ApiTags('organization')
@Controller()
export class OrganizationController {
  constructor(private readonly org: OrganizationService) {}

  @Get('brands')
  @Authenticated()
  @ApiOkResponse({ type: [BrandDto] })
  brands(): Promise<BrandDto[]> {
    return this.org.brands();
  }

  @Post('brands')
  @HqOnly()
  @ApiCreatedResponse({ type: BrandDto })
  createBrand(@Body() dto: CreateBrandDto): Promise<BrandDto> {
    return this.org.createBrand(dto);
  }

  @Patch('brands/:id')
  @HqOnly()
  @ApiOkResponse({ type: BrandDto })
  updateBrand(@Param('id') id: string, @Body() dto: UpdateBrandDto): Promise<BrandDto> {
    return this.org.updateBrand(id, dto);
  }

  /** 區域與其縣市區。 */
  @Get('regions')
  @Authenticated()
  @ApiOkResponse({ type: [RegionDto] })
  regions(): Promise<RegionDto[]> {
    return this.org.regions();
  }

  @Post('regions')
  @HqOnly()
  @ApiCreatedResponse({ type: RegionDto })
  createRegion(@Body() dto: CreateRegionDto): Promise<RegionDto> {
    return this.org.createRegion(dto);
  }

  @Patch('regions/:id')
  @HqOnly()
  @ApiOkResponse({ type: RegionDto })
  updateRegion(@Param('id') id: string, @Body() dto: UpdateRegionDto): Promise<RegionDto> {
    return this.org.updateRegion(id, dto);
  }

  @Post('areas')
  @HqOnly()
  @ApiCreatedResponse({ type: AreaDto })
  createArea(@Body() dto: CreateAreaDto): Promise<AreaDto> {
    return this.org.createArea(dto);
  }

  @Patch('areas/:id')
  @HqOnly()
  @ApiOkResponse({ type: AreaDto })
  updateArea(@Param('id') id: string, @Body() dto: UpdateAreaDto): Promise<AreaDto> {
    return this.org.updateArea(id, dto);
  }

  @Get('teams')
  @Authenticated()
  @ApiOkResponse({ type: [TeamSummaryDto] })
  teams(@Query() query: TeamListQueryDto): Promise<TeamSummaryDto[]> {
    return this.org.teams(query);
  }

  /** 目前使用者負責的團隊（前端用來做團隊切換）；總部回傳所有啟用中的團隊。 */
  @Get('me/teams')
  @Authenticated()
  @ApiOkResponse({ type: [TeamSummaryDto] })
  myTeams(@CurrentUser() user: AuthUser): Promise<TeamSummaryDto[]> {
    return this.org.myTeams(user.id, isHqAdmin(user));
  }

  /** 目前團隊與成員（團隊負責人）。 */
  @Get('teams/current')
  @TeamScoped()
  @ApiOkResponse({ type: TeamDto })
  currentTeam(@CurrentTeam() teamId: string): Promise<TeamDto> {
    return this.org.team(teamId);
  }

  @Post('teams')
  @HqOnly()
  @ApiCreatedResponse({ type: TeamDto })
  createTeam(@Body() dto: CreateTeamDto): Promise<TeamDto> {
    return this.org.createTeam(dto);
  }

  @Get('teams/:id')
  @HqOnly()
  @ApiOkResponse({ type: TeamDto })
  team(@Param('id') id: string): Promise<TeamDto> {
    return this.org.team(id);
  }

  @Patch('teams/:id')
  @HqOnly()
  @ApiOkResponse({ type: TeamDto })
  updateTeam(@Param('id') id: string, @Body() dto: UpdateTeamDto): Promise<TeamDto> {
    return this.org.updateTeam(id, dto);
  }

  /** 加入或更新成員（主要團隊或兼任）。 */
  @Put('teams/:id/members/:teacherId')
  @HqOnly()
  @ApiOkResponse({ type: TeamDto })
  setMember(
    @Param('id') id: string,
    @Param('teacherId') teacherId: string,
    @Body() dto: SetTeamMemberDto,
  ): Promise<TeamDto> {
    return this.org.setMember(id, teacherId, dto.isPrimary ?? true);
  }

  @Delete('teams/:id/members/:teacherId')
  @HqOnly()
  @ApiOkResponse({ type: TeamDto })
  removeMember(@Param('id') id: string, @Param('teacherId') teacherId: string): Promise<TeamDto> {
    return this.org.removeMember(id, teacherId);
  }
}
