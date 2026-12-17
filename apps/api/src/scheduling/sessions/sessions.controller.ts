import { Body, Controller, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { BranchScoped, CurrentBranch, CurrentUser } from '../../common/auth/access.decorators';
import { type AuthUser, isHqAdmin } from '../../common/auth/auth-user';
import { uuidPipe } from '../shared/params';
import {
  CancelSessionDto,
  GenerateSessionsDto,
  GenerateSessionsResultDto,
  SessionDto,
  UpdateSessionDto,
} from './sessions.dto';
import { type Actor, SessionsService } from './sessions.service';

const actorOf = (user: AuthUser, branchId: string): Actor => ({
  userId: user.id,
  viewer: { branchId, isHq: isHqAdmin(user) },
});

/**
 * 課堂的展開與單堂異動（分校主任、行政）。
 * 有衝突時回 409 `SESSION_CONFLICT`，`details.conflicts` 列出全部衝突，不寫入。
 */
@ApiTags('sessions')
@Controller()
export class SessionsController {
  constructor(private readonly sessions: SessionsService) {}

  /** 依班級的排課規則展開整期課堂（跳過停課日、順延到滿總堂數）。`dryRun: true` 只預覽。 */
  @Post('classes/:classId/sessions/generate')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @HttpCode(200)
  @ApiOkResponse({ type: GenerateSessionsResultDto })
  generate(
    @CurrentUser() user: AuthUser,
    @CurrentBranch() branchId: string,
    @Param('classId', uuidPipe) classId: string,
    @Body() dto: GenerateSessionsDto,
  ): Promise<GenerateSessionsResultDto> {
    return this.sessions.generate(branchId, classId, dto.dryRun ?? false, actorOf(user, branchId));
  }

  /** 單堂改期、換老師、換教室。 */
  @Patch('sessions/:id')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: SessionDto })
  update(
    @CurrentUser() user: AuthUser,
    @CurrentBranch() branchId: string,
    @Param('id', uuidPipe) id: string,
    @Body() dto: UpdateSessionDto,
  ): Promise<SessionDto> {
    return this.sessions.update(branchId, id, dto, actorOf(user, branchId));
  }

  @Post('sessions/:id/cancel')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @HttpCode(200)
  @ApiOkResponse({ type: SessionDto })
  cancel(
    @CurrentUser() user: AuthUser,
    @CurrentBranch() branchId: string,
    @Param('id', uuidPipe) id: string,
    @Body() dto: CancelSessionDto,
  ): Promise<SessionDto> {
    return this.sessions.cancel(branchId, id, dto, actorOf(user, branchId));
  }
}
