import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { BranchScoped, CurrentBranch, CurrentUser } from '../../common/auth/access.decorators';
import type { AuthUser } from '../../common/auth/auth-user';
import { ApiPageResponse, type Page } from '../../common/http/pagination';
import {
  CreatePaymentDto,
  PaymentDto,
  PaymentListQueryDto,
  ReversePaymentDto,
} from './payments.dto';
import { ReceiptDto } from '../receipts/receipts.dto';
import { ReceiptsService } from '../receipts/receipts.service';
import { PaymentsService } from './payments.service';

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly receipts: ReceiptsService,
  ) {}

  /** 收款紀錄（含沖正），依收款時間新到舊排序。 */
  @Get()
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiPageResponse(PaymentDto)
  list(
    @CurrentBranch() branchId: string,
    @Query() query: PaymentListQueryDto,
  ): Promise<Page<PaymentDto>> {
    return this.payments.list(branchId, query);
  }

  @Get(':id')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: PaymentDto })
  get(@CurrentBranch() branchId: string, @Param('id') id: string): Promise<PaymentDto> {
    return this.payments.get(branchId, id);
  }

  /** 收款並沖到一或多張帳單；支援部分付款，沖帳後剩下的金額為預收款。 */
  @Post()
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiCreatedResponse({ type: PaymentDto })
  create(
    @CurrentBranch() branchId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePaymentDto,
  ): Promise<PaymentDto> {
    return this.payments.create(branchId, user.id, dto);
  }

  /** 沖正：新增一筆負數收款（`reversalOfId` 指向原收款），帳單狀態回復。回傳沖正的那筆收款。 */
  @Post(':id/reverse')
  @HttpCode(201)
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiCreatedResponse({ type: PaymentDto })
  reverse(
    @CurrentBranch() branchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ReversePaymentDto,
  ): Promise<PaymentDto> {
    return this.payments.reverse(branchId, user.id, id, dto);
  }

  /**
   * 補開收據：原收據作廢後，為這筆收款開立新編號的收據（舊收據維持作廢）。只有分校主任可以補開。
   * 收款仍有有效收據、已被沖正、或本身是沖正紀錄時回 409。
   */
  @Post(':id/reissue-receipt')
  @HttpCode(201)
  @BranchScoped('BRANCH_MANAGER')
  @ApiCreatedResponse({ type: ReceiptDto })
  reissueReceipt(@CurrentBranch() branchId: string, @Param('id') id: string): Promise<ReceiptDto> {
    return this.receipts.reissue(branchId, id);
  }
}
