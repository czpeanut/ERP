import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { BranchScoped, CurrentBranch, CurrentUser } from '../../common/auth/access.decorators';
import { type AuthUser, isHqAdmin } from '../../common/auth/auth-user';
import { ConflictCheckService } from './conflict-check.service';
import { ConflictCheckRequestDto, ConflictCheckResultDto } from './conflicts.dto';

@ApiTags('scheduling')
@Controller('scheduling')
export class ConflictsController {
  constructor(private readonly conflicts: ConflictCheckService) {}

  /**
   * 排課前檢查：輸入目前分校的候選課堂，回傳所有衝突（不寫入任何資料）。
   * 其他分校的課堂只顯示為忙碌（不提供課堂與班級 ID），總部除外。
   */
  @Post('check')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @HttpCode(200)
  @ApiOkResponse({ type: ConflictCheckResultDto })
  async check(
    @CurrentUser() user: AuthUser,
    @CurrentBranch() branchId: string,
    @Body() dto: ConflictCheckRequestDto,
  ): Promise<ConflictCheckResultDto> {
    const conflicts = await this.conflicts.check(
      branchId,
      dto.candidates.map((c) => ({
        classId: c.classId,
        teacherId: c.teacherId,
        classroomId: c.classroomId ?? null,
        startsAt: new Date(c.startsAt),
        endsAt: new Date(c.endsAt),
      })),
      { excludeSessionIds: dto.excludeSessionIds },
    );
    return {
      ok: conflicts.length === 0,
      conflicts: this.conflicts.toDtos(conflicts, { branchId, isHq: isHqAdmin(user) }),
    };
  }
}
