import { Body, Controller, Get, HttpCode, Param, Post, Put, Res } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  Authenticated,
  CurrentTeam,
  CurrentUser,
  TeamScoped,
} from '../../common/auth/access.decorators';
import type { AuthUser } from '../../common/auth/auth-user';
import { uuidPipe } from '../shared/params';
import { PlanDocumentsService } from './plan-documents.service';
import { PlanReviewsService } from './plan-reviews.service';
import { sendPdf } from './plans.controller';
import {
  CompleteTeamReviewDto,
  CreatePlanCommentDto,
  PlanCommentDto,
  TeacherPlanReplyDto,
  TeacherPlanScheduleDto,
  TeamPlanReviewDetailDto,
  TeamPlanReviewDto,
} from './plans.dto';

/** 團隊校稿：團隊負責人（x-team-id）與總部。 */
@ApiTags('schedule-plans')
@Controller('team/plan-reviews')
export class TeamPlanReviewsController {
  constructor(private readonly reviews: PlanReviewsService) {}

  @Get()
  @TeamScoped()
  @ApiOkResponse({ type: [TeamPlanReviewDto] })
  list(@CurrentTeam() teamId: string): Promise<TeamPlanReviewDto[]> {
    return this.reviews.listForTeam(teamId);
  }

  @Get(':planId')
  @TeamScoped()
  @ApiOkResponse({ type: TeamPlanReviewDetailDto })
  get(
    @CurrentTeam() teamId: string,
    @Param('planId', uuidPipe) planId: string,
  ): Promise<TeamPlanReviewDetailDto> {
    return this.reviews.getForTeam(teamId, planId);
  }

  /** 勾選「講師校稿」：之後團隊講師看得到課表並可以回覆。 */
  @Post(':planId/open-teacher-review')
  @HttpCode(200)
  @TeamScoped()
  @ApiOkResponse({ type: TeamPlanReviewDto })
  openTeacherReview(
    @CurrentTeam() teamId: string,
    @Param('planId', uuidPipe) planId: string,
  ): Promise<TeamPlanReviewDto> {
    return this.reviews.openTeacherReview(teamId, planId);
  }

  /** 勾選「校稿完成」。 */
  @Post(':planId/complete')
  @HttpCode(200)
  @TeamScoped()
  @ApiOkResponse({ type: TeamPlanReviewDto })
  complete(
    @CurrentTeam() teamId: string,
    @Param('planId', uuidPipe) planId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CompleteTeamReviewDto,
  ): Promise<TeamPlanReviewDto> {
    return this.reviews.complete(teamId, planId, user, dto);
  }

  @Post(':planId/comments')
  @TeamScoped()
  @ApiCreatedResponse({ type: PlanCommentDto })
  comment(
    @CurrentTeam() teamId: string,
    @Param('planId', uuidPipe) planId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePlanCommentDto,
  ): Promise<PlanCommentDto> {
    return this.reviews.commentForTeam(teamId, planId, user, dto);
  }
}

/** 講師校稿：登入的講師（帳號已關聯老師資料）。 */
@ApiTags('schedule-plans')
@Controller('me/plan-schedules')
export class TeacherPlanSchedulesController {
  constructor(
    private readonly reviews: PlanReviewsService,
    private readonly documents: PlanDocumentsService,
  ) {}

  /** 自己的邀課函 PDF（課表定稿後）。 */
  @Get(':planId/invitation-pdf')
  @Authenticated()
  @ApiProduces('application/pdf')
  @ApiOkResponse({ description: 'PDF 檔', schema: { type: 'string', format: 'binary' } })
  async invitationPdf(
    @CurrentUser() user: AuthUser,
    @Param('planId', uuidPipe) planId: string,
    @Res() res: Response,
  ): Promise<void> {
    sendPdf(res, await this.documents.ownInvitation(user, planId));
  }

  /** 講師在各課表版本中的課；未開放講師校稿的版本顯示「排課中」、不含課程。 */
  @Get()
  @Authenticated()
  @ApiOkResponse({ type: [TeacherPlanScheduleDto] })
  list(@CurrentUser() user: AuthUser): Promise<TeacherPlanScheduleDto[]> {
    return this.reviews.listForTeacher(user);
  }

  /** 回覆校稿意見（可重複修改，直到團隊完成校稿）。 */
  @Put(':planId/reply')
  @Authenticated()
  @ApiOkResponse({ type: TeacherPlanScheduleDto })
  reply(
    @CurrentUser() user: AuthUser,
    @Param('planId', uuidPipe) planId: string,
    @Body() dto: TeacherPlanReplyDto,
  ): Promise<TeacherPlanScheduleDto> {
    return this.reviews.reply(user, planId, dto);
  }
}
