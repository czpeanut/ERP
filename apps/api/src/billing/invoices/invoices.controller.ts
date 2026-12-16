import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { BranchScoped, CurrentBranch } from '../../common/auth/access.decorators';
import { ApiPageResponse, type Page } from '../../common/http/pagination';
import { InvoiceDetailDto, InvoiceDto, InvoiceListQueryDto, VoidInvoiceDto } from './invoices.dto';
import { InvoicesService } from './invoices.service';

/** 帳單由報名自動開立（`enrollment.created`），這裡只提供查詢與作廢。 */
@ApiTags('invoices')
@Controller('invoices')
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  /** 查詢目前分校的帳單：可依學生、狀態、開立日期篩選，依開立時間新到舊排序。 */
  @Get()
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiPageResponse(InvoiceDto)
  list(
    @CurrentBranch() branchId: string,
    @Query() query: InvoiceListQueryDto,
  ): Promise<Page<InvoiceDto>> {
    return this.invoices.list(branchId, query);
  }

  @Get(':id')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: InvoiceDetailDto })
  get(@CurrentBranch() branchId: string, @Param('id') id: string): Promise<InvoiceDetailDto> {
    return this.invoices.get(branchId, id);
  }

  /** 作廢帳單：需填原因；已有收款的帳單不可作廢。 */
  @Post(':id/void')
  @HttpCode(200)
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: InvoiceDetailDto })
  void(
    @CurrentBranch() branchId: string,
    @Param('id') id: string,
    @Body() dto: VoidInvoiceDto,
  ): Promise<InvoiceDetailDto> {
    return this.invoices.void(branchId, id, dto);
  }
}
