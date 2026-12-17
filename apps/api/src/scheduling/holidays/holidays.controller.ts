import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { BranchScoped, CurrentBranch, CurrentUser } from '../../common/auth/access.decorators';
import { type AuthUser, isHqAdmin } from '../../common/auth/auth-user';
import { uuidPipe } from '../shared/params';
import { CreateHolidayDto, HolidayDto, HolidayListQueryDto } from './holidays.dto';
import { HolidaysService } from './holidays.service';

/**
 * 國定假日與停課日。列表包含總部設定的全分校停課日與目前分校自己的停課日。
 * 全分校停課日只有總部可以新增或刪除（總部同樣透過 x-branch-id 進入任一分校操作）。
 */
@ApiTags('holidays')
@Controller('holidays')
export class HolidaysController {
  constructor(private readonly holidays: HolidaysService) {}

  @Get()
  @BranchScoped()
  @ApiOkResponse({ type: [HolidayDto] })
  list(
    @CurrentBranch() branchId: string,
    @Query() query: HolidayListQueryDto,
  ): Promise<HolidayDto[]> {
    return this.holidays.list(branchId, query.from, query.to);
  }

  @Post()
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiCreatedResponse({ type: HolidayDto })
  create(
    @CurrentUser() user: AuthUser,
    @CurrentBranch() branchId: string,
    @Body() dto: CreateHolidayDto,
  ): Promise<HolidayDto> {
    return this.holidays.create(branchId, isHqAdmin(user), dto);
  }

  @Delete(':id')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @HttpCode(204)
  @ApiNoContentResponse()
  async remove(
    @CurrentUser() user: AuthUser,
    @CurrentBranch() branchId: string,
    @Param('id', uuidPipe) id: string,
  ): Promise<void> {
    await this.holidays.remove(branchId, isHqAdmin(user), id);
  }
}
