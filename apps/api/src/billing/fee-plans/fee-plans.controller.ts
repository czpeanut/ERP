import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { BranchScoped, CurrentBranch } from '../../common/auth/access.decorators';
import { CreateFeePlanDto, FeePlanDto, UpdateFeePlanDto } from './fee-plans.dto';
import { FeePlansService } from './fee-plans.service';

@ApiTags('fee-plans')
@Controller()
export class FeePlansController {
  constructor(private readonly feePlans: FeePlansService) {}

  /** 班級的收費方案（預設方案排第一）。班級是小集合，不分頁。 */
  @Get('classes/:classId/fee-plans')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: [FeePlanDto] })
  list(
    @CurrentBranch() branchId: string,
    @Param('classId') classId: string,
  ): Promise<FeePlanDto[]> {
    return this.feePlans.listByClass(branchId, classId);
  }

  /** 新增收費方案。班級的第一個方案一律為預設。 */
  @Post('classes/:classId/fee-plans')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiCreatedResponse({ type: FeePlanDto })
  create(
    @CurrentBranch() branchId: string,
    @Param('classId') classId: string,
    @Body() dto: CreateFeePlanDto,
  ): Promise<FeePlanDto> {
    return this.feePlans.create(branchId, classId, dto);
  }

  @Get('fee-plans/:id')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: FeePlanDto })
  get(@CurrentBranch() branchId: string, @Param('id') id: string): Promise<FeePlanDto> {
    return this.feePlans.get(branchId, id);
  }

  /** 改名稱或整批替換項目；已被帳單使用的方案不可修改項目。 */
  @Patch('fee-plans/:id')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: FeePlanDto })
  update(
    @CurrentBranch() branchId: string,
    @Param('id') id: string,
    @Body() dto: UpdateFeePlanDto,
  ): Promise<FeePlanDto> {
    return this.feePlans.update(branchId, id, dto);
  }

  /** 設為班級的預設方案。 */
  @Post('fee-plans/:id/set-default')
  @HttpCode(200)
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: FeePlanDto })
  setDefault(@CurrentBranch() branchId: string, @Param('id') id: string): Promise<FeePlanDto> {
    return this.feePlans.setDefault(branchId, id);
  }

  /** 刪除未被帳單使用、且不是預設的方案。 */
  @Delete('fee-plans/:id')
  @HttpCode(204)
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiNoContentResponse()
  remove(@CurrentBranch() branchId: string, @Param('id') id: string): Promise<void> {
    return this.feePlans.remove(branchId, id);
  }
}
