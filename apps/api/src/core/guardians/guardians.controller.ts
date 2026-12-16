import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { BranchScoped } from '../../common/auth/access.decorators';
import { ApiPageResponse, type Page } from '../../common/http/pagination';
import {
  CreateGuardianDto,
  GuardianDetailDto,
  GuardianDto,
  GuardianListQueryDto,
  UpdateGuardianDto,
} from './guardians.dto';
import { GuardiansService } from './guardians.service';

/**
 * 家長資料全公司共用：任何分校的主任與行政都能查詢與維護。
 * 仍宣告為 @BranchScoped，確保操作者在目前分校擁有主任或行政角色，稽核日誌也會記錄操作的分校。
 */
@ApiTags('guardians')
@Controller('guardians')
export class GuardiansController {
  constructor(private readonly guardians: GuardiansService) {}

  @Get()
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiPageResponse(GuardianDto)
  list(@Query() query: GuardianListQueryDto): Promise<Page<GuardianDto>> {
    return this.guardians.list(query);
  }

  @Get(':id')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: GuardianDetailDto })
  get(@Param('id') id: string): Promise<GuardianDetailDto> {
    return this.guardians.get(id);
  }

  @Post()
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiCreatedResponse({ type: GuardianDto })
  create(@Body() dto: CreateGuardianDto): Promise<GuardianDto> {
    return this.guardians.create(dto);
  }

  @Patch(':id')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: GuardianDto })
  update(@Param('id') id: string, @Body() dto: UpdateGuardianDto): Promise<GuardianDto> {
    return this.guardians.update(id, dto);
  }
}
