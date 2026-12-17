import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { BranchScoped, CurrentBranch, CurrentUser } from '../../common/auth/access.decorators';
import type { AuthUser } from '../../common/auth/auth-user';
import { ApiPageResponse, type Page } from '../../common/http/pagination';
import {
  CarryOverResultDto,
  CreateEnrollmentDto,
  EnrollmentDto,
  EnrollmentListQueryDto,
  WithdrawEnrollmentDto,
} from './enrollments.dto';
import { EnrollmentsService } from './enrollments.service';

@ApiTags('enrollments')
@Controller()
export class EnrollmentsController {
  constructor(private readonly enrollments: EnrollmentsService) {}

  /** 班級名單（老師點名也會用到，所以分校的任何角色都可查詢）。 */
  @Get('classes/:classId/enrollments')
  @BranchScoped()
  @ApiPageResponse(EnrollmentDto)
  listByClass(
    @CurrentBranch() branchId: string,
    @Param('classId') classId: string,
    @Query() query: EnrollmentListQueryDto,
  ): Promise<Page<EnrollmentDto>> {
    return this.enrollments.listByClass(branchId, classId, query);
  }

  /**
   * 報名（含插班）。成功後在同一個交易內發出 `enrollment.created`，由帳務模組產生帳單。
   * 班級須為 OPEN、未額滿，學生不可重複報名同一班。
   */
  @Post('classes/:classId/enrollments')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiCreatedResponse({ type: EnrollmentDto })
  enroll(
    @CurrentBranch() branchId: string,
    @CurrentUser() user: AuthUser,
    @Param('classId') classId: string,
    @Body() dto: CreateEnrollmentDto,
  ): Promise<EnrollmentDto> {
    return this.enrollments.enroll(branchId, classId, dto, user.id);
  }

  /** 學生在目前分校的報名紀錄。 */
  @Get('students/:studentId/enrollments')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiPageResponse(EnrollmentDto)
  listByStudent(
    @CurrentBranch() branchId: string,
    @Param('studentId') studentId: string,
    @Query() query: EnrollmentListQueryDto,
  ): Promise<Page<EnrollmentDto>> {
    return this.enrollments.listByStudent(branchId, studentId, query);
  }

  @Get('enrollments/:id')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: EnrollmentDto })
  get(@CurrentBranch() branchId: string, @Param('id') id: string): Promise<EnrollmentDto> {
    return this.enrollments.get(branchId, id);
  }

  /** 退班：狀態改為 WITHDRAWN，並發出 `enrollment.withdrawn`。 */
  /** 學年升級後結轉學生：上一學年班級的學生報名到這個班級（各自產生帳單）。 */
  @Post('classes/:classId/enrollments/carry-over')
  @HttpCode(200)
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: CarryOverResultDto })
  carryOver(
    @CurrentBranch() branchId: string,
    @CurrentUser() user: AuthUser,
    @Param('classId') classId: string,
  ): Promise<CarryOverResultDto> {
    return this.enrollments.carryOver(branchId, classId, user.id);
  }

  @Post('enrollments/:id/withdraw')
  @HttpCode(200)
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: EnrollmentDto })
  withdraw(
    @CurrentBranch() branchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: WithdrawEnrollmentDto,
  ): Promise<EnrollmentDto> {
    return this.enrollments.withdraw(branchId, id, dto, user.id);
  }
}
