import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { BranchScoped, CurrentBranch, CurrentUser } from '../../common/auth/access.decorators';
import type { AuthUser } from '../../common/auth/auth-user';
import { TimetableEntryDto, TimetableQueryDto } from './timetable.dto';
import { TimetableService } from './timetable.service';

@ApiTags('sessions')
@Controller('sessions')
export class TimetableController {
  constructor(private readonly timetable: TimetableService) {}

  /**
   * 課表：依老師、教室、班級查詢 [from, to]（台北日期）之間的課堂，依開始時間排序。
   * 不分頁（期間最多 93 天）。指定老師時跨分校查詢，其他分校的課堂只顯示為忙碌
   * （老師本人與總部除外）；教室與班級只查目前分校。
   */
  @Get()
  @BranchScoped()
  @ApiOkResponse({ type: [TimetableEntryDto] })
  list(
    @CurrentUser() user: AuthUser,
    @CurrentBranch() branchId: string,
    @Query() query: TimetableQueryDto,
  ): Promise<TimetableEntryDto[]> {
    return this.timetable.list(user, branchId, query);
  }
}
