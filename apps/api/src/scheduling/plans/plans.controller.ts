import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import {
  BranchScoped,
  CurrentBranch,
  CurrentUser,
  HqOnly,
} from '../../common/auth/access.decorators';
import type { AuthUser } from '../../common/auth/auth-user';
import { uuidPipe } from '../shared/params';
import { ClosedSlotsService } from './closed-slots.service';
import { type PdfFile, PlanDocumentsService } from './plan-documents.service';
import {
  ClosedSlotDto,
  CreateClosedSlotDto,
  CreatePlanCommentDto,
  CreateSchedulePlanDto,
  PlanCommentDto,
  ReplacePreferencesDto,
  SchedulePlanDetailDto,
  SchedulePlanDto,
  SchedulePlanListQueryDto,
  UpdateSchedulePlanDto,
  UpgradeResultDto,
  UpgradeSchedulePlanDto,
} from './plans.dto';
import { PlansService } from './plans.service';

/**
 * 課表版本與校稿流程。讀取、寫校稿意見：分校任何角色；填排課意願：分校主任、行政；
 * 建立版本與變更狀態：總部。
 */
@ApiTags('schedule-plans')
@Controller('schedule-plans')
export class PlansController {
  constructor(
    private readonly plans: PlansService,
    private readonly documents: PlanDocumentsService,
  ) {}

  @Get()
  @BranchScoped()
  @ApiOkResponse({ type: [SchedulePlanDto] })
  list(
    @CurrentBranch() branchId: string,
    @Query() query: SchedulePlanListQueryDto,
  ): Promise<SchedulePlanDto[]> {
    return this.plans.list(branchId, query);
  }

  @Get(':id')
  @BranchScoped()
  @ApiOkResponse({ type: SchedulePlanDetailDto })
  get(
    @CurrentBranch() branchId: string,
    @Param('id', uuidPipe) id: string,
  ): Promise<SchedulePlanDetailDto> {
    return this.plans.get(branchId, id);
  }

  /** 定稿課表 PDF（A4 橫式），含講師聯絡方式。 */
  @Get(':id/timetable-pdf')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiProduces('application/pdf')
  @ApiOkResponse({ description: 'PDF 檔', schema: { type: 'string', format: 'binary' } })
  async timetablePdf(
    @CurrentBranch() branchId: string,
    @Param('id', uuidPipe) id: string,
    @Res() res: Response,
  ): Promise<void> {
    sendPdf(res, await this.documents.timetable(branchId, id));
  }

  /** 講師邀課函 PDF（A4），含班主任聯絡方式。 */
  @Get(':id/invitations/:teacherId/pdf')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiProduces('application/pdf')
  @ApiOkResponse({ description: 'PDF 檔', schema: { type: 'string', format: 'binary' } })
  async invitationPdf(
    @CurrentBranch() branchId: string,
    @Param('id', uuidPipe) id: string,
    @Param('teacherId', uuidPipe) teacherId: string,
    @Res() res: Response,
  ): Promise<void> {
    sendPdf(res, await this.documents.invitation(branchId, id, teacherId));
  }

  /** 整張排課意願表替換（7 天 × 早／午／晚）；只能在排課中填寫。 */
  @Put(':id/preferences')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: SchedulePlanDetailDto })
  replacePreferences(
    @CurrentBranch() branchId: string,
    @Param('id', uuidPipe) id: string,
    @Body() dto: ReplacePreferencesDto,
  ): Promise<SchedulePlanDetailDto> {
    return this.plans.replacePreferences(branchId, id, dto);
  }

  /** 署名寫校稿意見；只能在班部校稿、團隊校稿階段，送出後不可修改。 */
  @Post(':id/comments')
  @BranchScoped()
  @ApiCreatedResponse({ type: PlanCommentDto })
  comment(
    @CurrentBranch() branchId: string,
    @Param('id', uuidPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePlanCommentDto,
  ): Promise<PlanCommentDto> {
    return this.plans.addComment(id, user, dto, branchId);
  }

  @Post()
  @HqOnly()
  @ApiCreatedResponse({ type: SchedulePlanDetailDto })
  create(@Body() dto: CreateSchedulePlanDto): Promise<SchedulePlanDetailDto> {
    return this.plans.create(dto);
  }

  @Patch(':id')
  @HqOnly()
  @ApiOkResponse({ type: SchedulePlanDetailDto })
  rename(
    @Param('id', uuidPipe) id: string,
    @Body() dto: UpdateSchedulePlanDto,
  ): Promise<SchedulePlanDetailDto> {
    return this.plans.rename(id, dto);
  }

  /** 刪除排課中、且沒有班級的版本。 */
  @Delete(':id')
  @HqOnly()
  @HttpCode(204)
  @ApiNoContentResponse()
  async remove(@Param('id', uuidPipe) id: string): Promise<void> {
    await this.plans.remove(id);
  }

  /** 排課中 → 班部校稿。之後版本內的班級與排課規則鎖定。 */
  @Post(':id/submit-branch-review')
  @HttpCode(200)
  @HqOnly()
  @ApiOkResponse({ type: SchedulePlanDetailDto })
  submitBranchReview(@Param('id', uuidPipe) id: string): Promise<SchedulePlanDetailDto> {
    return this.plans.submitBranchReview(id);
  }

  /** 班部校稿 → 團隊校稿。為每個有講師排在版本中的團隊建立團隊校稿。 */
  @Post(':id/submit-team-review')
  @HttpCode(200)
  @HqOnly()
  @ApiOkResponse({ type: SchedulePlanDetailDto })
  submitTeamReview(@Param('id', uuidPipe) id: string): Promise<SchedulePlanDetailDto> {
    return this.plans.submitTeamReview(id);
  }

  /** 團隊校稿 → 定稿。所有團隊都要勾選校稿完成；定稿後才能展開課堂。 */
  @Post(':id/finalize')
  @HttpCode(200)
  @HqOnly()
  @ApiOkResponse({ type: SchedulePlanDetailDto })
  finalize(@Param('id', uuidPipe) id: string): Promise<SchedulePlanDetailDto> {
    return this.plans.finalize(id);
  }

  /** 校稿中退回排課中以便修改；團隊校稿紀錄與講師回覆清除。 */
  @Post(':id/reopen')
  @HttpCode(200)
  @HqOnly()
  @ApiOkResponse({ type: SchedulePlanDetailDto })
  reopen(@Param('id', uuidPipe) id: string): Promise<SchedulePlanDetailDto> {
    return this.plans.reopen(id);
  }

  /** 學年升級：國三、高三不複製，其餘年級 +1，建立下一學年的版本（排課中）。 */
  @Post(':id/upgrade')
  @HqOnly()
  @ApiCreatedResponse({ type: UpgradeResultDto })
  upgrade(
    @Param('id', uuidPipe) id: string,
    @Body() dto: UpgradeSchedulePlanDto,
  ): Promise<UpgradeResultDto> {
    return this.plans.upgrade(id, dto);
  }
}

/** 分校每週固定的不營業時段。讀取：分校任何角色；修改：分校主任、行政。 */
@ApiTags('schedule-plans')
@Controller('closed-slots')
export class ClosedSlotsController {
  constructor(private readonly slots: ClosedSlotsService) {}

  @Get()
  @BranchScoped()
  @ApiOkResponse({ type: [ClosedSlotDto] })
  list(@CurrentBranch() branchId: string): Promise<ClosedSlotDto[]> {
    return this.slots.list(branchId);
  }

  @Post()
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiCreatedResponse({ type: ClosedSlotDto })
  create(
    @CurrentBranch() branchId: string,
    @Body() dto: CreateClosedSlotDto,
  ): Promise<ClosedSlotDto> {
    return this.slots.create(branchId, dto);
  }

  @Delete(':id')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @HttpCode(204)
  @ApiNoContentResponse()
  async remove(
    @CurrentBranch() branchId: string,
    @Param('id', uuidPipe) id: string,
  ): Promise<void> {
    await this.slots.remove(branchId, id);
  }
}

export function sendPdf(res: Response, file: PdfFile): void {
  res
    .status(200)
    .set({
      'Content-Type': 'application/pdf',
      'Content-Length': String(file.content.length),
      'Content-Disposition': `inline; filename="${file.filename}"`,
      'Cache-Control': 'no-store',
    })
    .end(file.content);
}
