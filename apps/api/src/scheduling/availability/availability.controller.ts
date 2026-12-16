import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { BranchScoped, CurrentBranch, CurrentUser } from '../../common/auth/access.decorators';
import type { AuthUser } from '../../common/auth/auth-user';
import { uuidPipe } from '../shared/params';
import { type TeacherWriteScope, teacherWriteScope } from '../teachers/teacher-access';
import { TeachersService } from '../teachers/teachers.service';
import {
  AvailabilityExceptionDto,
  AvailabilityRuleDto,
  AvailabilitySlotDto,
  CreateAvailabilityExceptionDto,
  CreateAvailabilityRuleDto,
  DateRangeQueryDto,
  OptionalDateRangeQueryDto,
  UpdateAvailabilityRuleDto,
} from './availability.dto';
import { AvailabilityService } from './availability.service';

/** 能維護老師時段的角色；老師本人只能維護自己的（見 teacherWriteScope）。 */
const MAINTAINERS = ['BRANCH_MANAGER', 'STAFF', 'TEACHER'] as const;

/**
 * 老師可授課時段。行政、主任、總部可維護所有老師；老師本人（TEACHER 角色、帳號已關聯）維護自己的。
 * 「只適用目前分校」的時段以 x-branch-id 指定的分校為準，不從 body 取分校 ID。
 */
@ApiTags('teacher-availability')
@Controller('teachers/:teacherId')
export class AvailabilityController {
  constructor(
    private readonly teachers: TeachersService,
    private readonly availability: AvailabilityService,
  ) {}

  private async authorize(
    user: AuthUser,
    branchId: string,
    teacherId: string,
  ): Promise<TeacherWriteScope> {
    const teacher = await this.teachers.require(teacherId);
    return teacherWriteScope(user, branchId, teacher);
  }

  // ───────────── 展開後的實際時段 ─────────────

  @Get('availability')
  @BranchScoped(...MAINTAINERS)
  @ApiOkResponse({ type: [AvailabilitySlotDto], description: '依開始時間排序' })
  async expand(
    @CurrentUser() user: AuthUser,
    @CurrentBranch() branchId: string,
    @Param('teacherId', uuidPipe) teacherId: string,
    @Query() query: DateRangeQueryDto,
  ): Promise<AvailabilitySlotDto[]> {
    await this.authorize(user, branchId, teacherId);
    return this.availability.expand(teacherId, query.from, query.to);
  }

  // ───────────── 每週固定時段 ─────────────

  @Get('availability-rules')
  @BranchScoped(...MAINTAINERS)
  @ApiOkResponse({ type: [AvailabilityRuleDto] })
  async listRules(
    @CurrentUser() user: AuthUser,
    @CurrentBranch() branchId: string,
    @Param('teacherId', uuidPipe) teacherId: string,
  ): Promise<AvailabilityRuleDto[]> {
    await this.authorize(user, branchId, teacherId);
    return this.availability.listRules(teacherId);
  }

  @Post('availability-rules')
  @BranchScoped(...MAINTAINERS)
  @ApiCreatedResponse({ type: AvailabilityRuleDto })
  async createRule(
    @CurrentUser() user: AuthUser,
    @CurrentBranch() branchId: string,
    @Param('teacherId', uuidPipe) teacherId: string,
    @Body() dto: CreateAvailabilityRuleDto,
  ): Promise<AvailabilityRuleDto> {
    await this.authorize(user, branchId, teacherId);
    return this.availability.createRule(teacherId, branchId, dto);
  }

  @Patch('availability-rules/:ruleId')
  @BranchScoped(...MAINTAINERS)
  @ApiOkResponse({ type: AvailabilityRuleDto })
  async updateRule(
    @CurrentUser() user: AuthUser,
    @CurrentBranch() branchId: string,
    @Param('teacherId', uuidPipe) teacherId: string,
    @Param('ruleId', uuidPipe) ruleId: string,
    @Body() dto: UpdateAvailabilityRuleDto,
  ): Promise<AvailabilityRuleDto> {
    const scope = await this.authorize(user, branchId, teacherId);
    return this.availability.updateRule(teacherId, ruleId, branchId, scope, dto);
  }

  @Delete('availability-rules/:ruleId')
  @BranchScoped(...MAINTAINERS)
  @HttpCode(204)
  @ApiNoContentResponse()
  async deleteRule(
    @CurrentUser() user: AuthUser,
    @CurrentBranch() branchId: string,
    @Param('teacherId', uuidPipe) teacherId: string,
    @Param('ruleId', uuidPipe) ruleId: string,
  ): Promise<void> {
    const scope = await this.authorize(user, branchId, teacherId);
    await this.availability.deleteRule(teacherId, ruleId, scope);
  }

  // ───────────── 特定日期例外 ─────────────

  @Get('availability-exceptions')
  @BranchScoped(...MAINTAINERS)
  @ApiOkResponse({ type: [AvailabilityExceptionDto] })
  async listExceptions(
    @CurrentUser() user: AuthUser,
    @CurrentBranch() branchId: string,
    @Param('teacherId', uuidPipe) teacherId: string,
    @Query() query: OptionalDateRangeQueryDto,
  ): Promise<AvailabilityExceptionDto[]> {
    await this.authorize(user, branchId, teacherId);
    return this.availability.listExceptions(teacherId, query);
  }

  @Post('availability-exceptions')
  @BranchScoped(...MAINTAINERS)
  @ApiCreatedResponse({ type: AvailabilityExceptionDto })
  async createException(
    @CurrentUser() user: AuthUser,
    @CurrentBranch() branchId: string,
    @Param('teacherId', uuidPipe) teacherId: string,
    @Body() dto: CreateAvailabilityExceptionDto,
  ): Promise<AvailabilityExceptionDto> {
    await this.authorize(user, branchId, teacherId);
    return this.availability.createException(teacherId, dto);
  }

  @Delete('availability-exceptions/:exceptionId')
  @BranchScoped(...MAINTAINERS)
  @HttpCode(204)
  @ApiNoContentResponse()
  async deleteException(
    @CurrentUser() user: AuthUser,
    @CurrentBranch() branchId: string,
    @Param('teacherId', uuidPipe) teacherId: string,
    @Param('exceptionId', uuidPipe) exceptionId: string,
  ): Promise<void> {
    await this.authorize(user, branchId, teacherId);
    await this.availability.deleteException(teacherId, exceptionId);
  }
}
