import { Body, Controller, Get, HttpCode, Param, Post, Query, Res } from '@nestjs/common';
import { ApiOkResponse, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { BranchScoped, CurrentBranch } from '../../common/auth/access.decorators';
import { ApiPageResponse, type Page } from '../../common/http/pagination';
import { ReceiptDto, ReceiptListQueryDto, VoidReceiptDto } from './receipts.dto';
import { ReceiptsService } from './receipts.service';

/** 收據由收款自動開立，這裡提供查詢、列印（PDF）與作廢。 */
@ApiTags('receipts')
@Controller('receipts')
export class ReceiptsController {
  constructor(private readonly receipts: ReceiptsService) {}

  /** 依編號新到舊排序。 */
  @Get()
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiPageResponse(ReceiptDto)
  list(
    @CurrentBranch() branchId: string,
    @Query() query: ReceiptListQueryDto,
  ): Promise<Page<ReceiptDto>> {
    return this.receipts.list(branchId, query);
  }

  @Get(':id')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: ReceiptDto })
  get(@CurrentBranch() branchId: string, @Param('id') id: string): Promise<ReceiptDto> {
    return this.receipts.get(branchId, id);
  }

  /** 收據 PDF（A4），可直接列印。作廢的收據會加上「作廢」標記。 */
  @Get(':id/pdf')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiProduces('application/pdf')
  @ApiOkResponse({ description: 'PDF 檔', schema: { type: 'string', format: 'binary' } })
  async pdf(
    @CurrentBranch() branchId: string,
    @Param('id') id: string,
    @Res() res: Response,
  ): Promise<void> {
    const { filename, content } = await this.receipts.pdf(branchId, id);
    res
      .status(200)
      .set({
        'Content-Type': 'application/pdf',
        'Content-Length': String(content.length),
        'Content-Disposition': `inline; filename="${filename}"`,
        'Cache-Control': 'no-store',
      })
      .end(content);
  }

  /**
   * 作廢收據（例如列印錯誤），需填原因；只有分校主任可以作廢。收款本身不受影響，編號不重用。
   * 要退回收款請沖正收款，原收據會自動作廢。
   */
  @Post(':id/void')
  @HttpCode(200)
  @BranchScoped('BRANCH_MANAGER')
  @ApiOkResponse({ type: ReceiptDto })
  void(
    @CurrentBranch() branchId: string,
    @Param('id') id: string,
    @Body() dto: VoidReceiptDto,
  ): Promise<ReceiptDto> {
    return this.receipts.void(branchId, id, dto);
  }
}
