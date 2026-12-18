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
import { ApiCreatedResponse, ApiOkResponse, ApiProduces, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  Authenticated,
  BranchScoped,
  CurrentBranch,
  CurrentTeam,
  CurrentUser,
  CurrentVendor,
  HqOnly,
  TeamScoped,
  VendorScoped,
} from '../common/auth/access.decorators';
import type { AuthUser } from '../common/auth/auth-user';
import { uuidPipe } from '../common/http/uuid-pipe';
import { BookInventoryService } from './book-inventory.service';
import { BookOrdersService } from './book-orders.service';
import { BookStatsService } from './book-stats.service';
import {
  BookDto,
  BookInventoryQueryDto,
  BookListQueryDto,
  BookMovementDto,
  BookOrderDto,
  BookOrderListQueryDto,
  BookSettlementDto,
  BookStatsQueryDto,
  BookStatsRowDto,
  BookStockDto,
  ConfirmBookOrderDto,
  CopyBooksQueryDto,
  CreateBookDto,
  CreateBookOrderDto,
  CreateVendorDto,
  DeliverBookOrderDto,
  IssueBooksDto,
  TeamBookStatsRowDto,
  UpdateBookDto,
  UpdateVendorDto,
  VendorAccountDto,
  VendorDto,
} from './books.dto';
import { BooksService } from './books.service';
import { VendorsService } from './vendors.service';
import { invalid } from './errors';
import { buildXlsx, sendXlsx } from './xlsx';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const STATUS_LABEL = {
  ORDERED: '已叫書',
  IN_PRODUCTION: '製作中',
  DELIVERED: '已送達',
  CANCELLED: '已取消',
} as const;
const KIND_LABEL = { INITIAL: '叫書', RESTOCK: '補書' } as const;

// ───────────── 廠商（總部管理） ─────────────

@ApiTags('books')
@Controller('vendors')
export class VendorsController {
  constructor(private readonly vendors: VendorsService) {}

  @Get()
  @Authenticated()
  @ApiQuery({ name: 'includeInactive', required: false, type: Boolean })
  @ApiOkResponse({ type: [VendorDto] })
  list(@Query('includeInactive') includeInactive?: string): Promise<VendorDto[]> {
    return this.vendors.list(includeInactive === 'true');
  }

  @Post()
  @HqOnly()
  @ApiCreatedResponse({ type: VendorDto })
  create(@Body() dto: CreateVendorDto): Promise<VendorDto> {
    return this.vendors.create(dto);
  }

  @Patch(':id')
  @HqOnly()
  @ApiOkResponse({ type: VendorDto })
  update(@Param('id', uuidPipe) id: string, @Body() dto: UpdateVendorDto): Promise<VendorDto> {
    return this.vendors.update(id, dto);
  }

  @Get(':id/accounts')
  @HqOnly()
  @ApiOkResponse({ type: [VendorAccountDto] })
  accounts(@Param('id', uuidPipe) id: string): Promise<VendorAccountDto[]> {
    return this.vendors.accounts(id);
  }

  /** 連結「廠商」角色的帳號（帳號先在使用者管理建立）。 */
  @Put(':id/accounts/:userId')
  @HqOnly()
  @ApiOkResponse({ type: [VendorAccountDto] })
  link(
    @Param('id', uuidPipe) id: string,
    @Param('userId', uuidPipe) userId: string,
  ): Promise<VendorAccountDto[]> {
    return this.vendors.linkAccount(id, userId);
  }

  @Delete(':id/accounts/:userId')
  @HqOnly()
  @ApiOkResponse({ type: [VendorAccountDto] })
  unlink(
    @Param('id', uuidPipe) id: string,
    @Param('userId', uuidPipe) userId: string,
  ): Promise<VendorAccountDto[]> {
    return this.vendors.unlinkAccount(id, userId);
  }
}

// ───────────── 書單 ─────────────

/** 團隊負責人管理書單。 */
@ApiTags('books')
@Controller('team/books')
export class TeamBooksController {
  constructor(
    private readonly books: BooksService,
    private readonly stats: BookStatsService,
  ) {}

  @Get()
  @TeamScoped()
  @ApiOkResponse({ type: [BookDto] })
  list(@CurrentTeam() teamId: string, @Query() q: BookListQueryDto): Promise<BookDto[]> {
    return this.books.listForTeam(teamId, q);
  }

  @Post()
  @TeamScoped()
  @ApiCreatedResponse({ type: BookDto })
  create(@CurrentTeam() teamId: string, @Body() dto: CreateBookDto): Promise<BookDto> {
    return this.books.create(teamId, dto);
  }

  @Patch(':id')
  @TeamScoped()
  @ApiOkResponse({ type: BookDto })
  update(
    @CurrentTeam() teamId: string,
    @Param('id', uuidPipe) id: string,
    @Body() dto: UpdateBookDto,
  ): Promise<BookDto> {
    return this.books.update(teamId, id, dto);
  }

  /** 把某學期的書單複製到另一學期。 */
  @Post('copy')
  @HttpCode(200)
  @TeamScoped()
  @ApiOkResponse({ type: [BookDto] })
  copy(@CurrentTeam() teamId: string, @Query() q: CopyBooksQueryDto): Promise<BookDto[]> {
    if (q.from === q.to) throw invalid('來源與目標學期不可相同');
    return this.books.copyTerm(teamId, q.from, q.to);
  }

  /** 各講師叫書量。 */
  @Get('stats')
  @TeamScoped()
  @ApiOkResponse({ type: [TeamBookStatsRowDto] })
  teamStats(
    @CurrentTeam() teamId: string,
    @Query() q: BookStatsQueryDto,
  ): Promise<TeamBookStatsRowDto[]> {
    return this.stats.byTeacher(teamId, q.term);
  }
}

// ───────────── 分校：叫書與書庫 ─────────────

@ApiTags('books')
@Controller()
export class BranchBooksController {
  constructor(
    private readonly books: BooksService,
    private readonly orders: BookOrdersService,
    private readonly inventory: BookInventoryService,
  ) {}

  /** 分校可以叫的書。 */
  @Get('books')
  @BranchScoped('BRANCH_MANAGER', 'STAFF', 'TEACHER')
  @ApiOkResponse({ type: [BookDto] })
  catalog(@CurrentBranch() branchId: string, @Query() q: BookListQueryDto): Promise<BookDto[]> {
    return this.books.listForBranch(branchId, q);
  }

  @Post('book-orders')
  @BranchScoped('BRANCH_MANAGER', 'STAFF', 'TEACHER')
  @ApiCreatedResponse({ type: [BookOrderDto], description: '依廠商拆成多張叫書單' })
  createOrder(
    @CurrentBranch() branchId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateBookOrderDto,
  ): Promise<BookOrderDto[]> {
    return this.orders.create(branchId, user, dto);
  }

  /** 叫書單；講師只看得到自己叫的。 */
  @Get('book-orders')
  @BranchScoped('BRANCH_MANAGER', 'STAFF', 'TEACHER')
  @ApiOkResponse({ type: [BookOrderDto] })
  listOrders(
    @CurrentBranch() branchId: string,
    @CurrentUser() user: AuthUser,
    @Query() q: BookOrderListQueryDto,
  ): Promise<BookOrderDto[]> {
    return this.orders.listForBranch(branchId, user, q.status);
  }

  @Get('book-orders/:id')
  @BranchScoped('BRANCH_MANAGER', 'STAFF', 'TEACHER')
  @ApiOkResponse({ type: BookOrderDto })
  getOrder(
    @CurrentBranch() branchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<BookOrderDto> {
    return this.orders.getForBranch(branchId, user, id);
  }

  @Post('book-orders/:id/cancel')
  @HttpCode(200)
  @BranchScoped('BRANCH_MANAGER', 'STAFF', 'TEACHER')
  @ApiOkResponse({ type: BookOrderDto })
  cancelOrder(
    @CurrentBranch() branchId: string,
    @CurrentUser() user: AuthUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<BookOrderDto> {
    return this.orders.cancel(branchId, user, id);
  }

  @Get('book-inventory')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: [BookStockDto] })
  stock(
    @CurrentBranch() branchId: string,
    @Query() q: BookInventoryQueryDto,
  ): Promise<BookStockDto[]> {
    return this.inventory.summary(branchId, q.term);
  }

  @Get('book-inventory/export.xlsx')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiProduces(XLSX)
  @ApiOkResponse({ description: '書庫 Excel' })
  async stockXlsx(
    @CurrentBranch() branchId: string,
    @Query() q: BookInventoryQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    const rows = await this.inventory.summary(branchId, q.term);
    const file = await buildXlsx(
      '書庫',
      [
        { header: '學期', value: (r) => r.term },
        { header: '年級', width: 8, value: (r) => r.grade },
        { header: '書名', width: 30, value: (r) => r.title },
        { header: '團隊', width: 18, value: (r) => r.teamName },
        { header: '廠商', width: 18, value: (r) => r.vendorName },
        { header: '期初', width: 8, value: (r) => r.carried },
        { header: '進書', width: 8, value: (r) => r.received },
        { header: '補書', width: 8, value: (r) => r.restocked },
        { header: '發書', width: 8, value: (r) => r.issued },
        { header: '剩餘', width: 8, value: (r) => r.remaining },
        { header: '在途', width: 8, value: (r) => r.onOrder },
      ],
      rows,
    );
    sendXlsx(res, `書庫${q.term ? `-${q.term}` : ''}.xlsx`, file);
  }

  @Get('book-inventory/settlements')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: [BookSettlementDto] })
  settlements(
    @CurrentBranch() branchId: string,
    @Query() q: BookInventoryQueryDto,
  ): Promise<BookSettlementDto[]> {
    return this.inventory.settlements(branchId, { term: q.term });
  }

  @Get('book-inventory/settlements/export.xlsx')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiProduces(XLSX)
  @ApiOkResponse({ description: '入庫結清紀錄 Excel' })
  async settlementsXlsx(
    @CurrentBranch() branchId: string,
    @Query() q: BookInventoryQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    const rows = await this.inventory.settlements(branchId, { term: q.term });
    const file = await buildXlsx(
      '入庫紀錄',
      [
        { header: '結清時間', width: 20, value: (r) => r.settledAt.slice(0, 16).replace('T', ' ') },
        { header: '書名', width: 30, value: (r) => r.title },
        { header: '期初', width: 8, value: (r) => r.carried },
        { header: '進書', width: 8, value: (r) => r.received },
        { header: '補書', width: 8, value: (r) => r.restocked },
        { header: '發書', width: 8, value: (r) => r.issued },
        { header: '剩餘（結轉）', width: 12, value: (r) => r.remaining },
        { header: '結清人', value: (r) => r.settledByName },
      ],
      rows,
    );
    sendXlsx(res, `入庫紀錄${q.term ? `-${q.term}` : ''}.xlsx`, file);
  }

  @Get('book-inventory/:bookId/movements')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: [BookMovementDto] })
  movements(
    @CurrentBranch() branchId: string,
    @Param('bookId', uuidPipe) bookId: string,
  ): Promise<BookMovementDto[]> {
    return this.inventory.movements(branchId, bookId);
  }

  @Post('book-inventory/:bookId/issue')
  @HttpCode(200)
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: BookStockDto })
  issue(
    @CurrentBranch() branchId: string,
    @CurrentUser() user: AuthUser,
    @Param('bookId', uuidPipe) bookId: string,
    @Body() dto: IssueBooksDto,
  ): Promise<BookStockDto> {
    return this.inventory.issue(branchId, user, bookId, dto);
  }

  /** 入庫並記錄（結清）。 */
  @Post('book-inventory/:bookId/settle')
  @HttpCode(200)
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: BookSettlementDto })
  settle(
    @CurrentBranch() branchId: string,
    @CurrentUser() user: AuthUser,
    @Param('bookId', uuidPipe) bookId: string,
  ): Promise<BookSettlementDto> {
    return this.inventory.settle(branchId, user, bookId);
  }
}

// ───────────── 廠商入口 ─────────────

@ApiTags('books')
@Controller('vendor')
export class VendorPortalController {
  constructor(
    private readonly vendors: VendorsService,
    private readonly orders: BookOrdersService,
  ) {}

  @Get('me')
  @VendorScoped()
  @ApiOkResponse({ type: VendorDto })
  me(@CurrentVendor() vendorId: string): Promise<VendorDto> {
    return this.vendors.get(vendorId);
  }

  @Get('orders')
  @VendorScoped()
  @ApiOkResponse({ type: [BookOrderDto] })
  list(
    @CurrentVendor() vendorId: string,
    @Query() q: BookOrderListQueryDto,
  ): Promise<BookOrderDto[]> {
    return this.orders.listForVendor(vendorId, q.status);
  }

  @Get('orders/export.xlsx')
  @VendorScoped()
  @ApiProduces(XLSX)
  @ApiOkResponse({ description: '叫書單 Excel（每本書一列）' })
  async exportXlsx(
    @CurrentVendor() vendorId: string,
    @Query() q: BookOrderListQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    const orders = await this.orders.listForVendor(vendorId, q.status);
    const rows = orders.flatMap((o) => o.lines.map((l) => ({ o, l })));
    const file = await buildXlsx(
      '叫書單',
      [
        { header: '叫書日', width: 12, value: ({ o }) => o.createdAt.slice(0, 10) },
        { header: '分校', width: 16, value: ({ o }) => o.branchName },
        { header: '類型', width: 8, value: ({ o }) => KIND_LABEL[o.kind] },
        { header: '狀態', width: 10, value: ({ o }) => STATUS_LABEL[o.status] },
        { header: '學期', width: 8, value: ({ l }) => l.term },
        { header: '年級', width: 8, value: ({ l }) => l.grade },
        { header: '書名', width: 30, value: ({ l }) => l.title },
        { header: '數量', width: 8, value: ({ l }) => l.quantity },
        { header: '叫書人', value: ({ o }) => o.requestedByName },
        { header: '預計送出', width: 12, value: ({ o }) => o.expectedDate },
        { header: '送達日', width: 12, value: ({ o }) => o.deliveredOn },
        { header: '備註', width: 30, value: ({ o }) => o.note },
      ],
      rows,
    );
    sendXlsx(res, '叫書單.xlsx', file);
  }

  @Get('orders/:id')
  @VendorScoped()
  @ApiOkResponse({ type: BookOrderDto })
  get(@CurrentVendor() vendorId: string, @Param('id', uuidPipe) id: string): Promise<BookOrderDto> {
    return this.orders.getForVendor(vendorId, id);
  }

  @Post('orders/:id/confirm')
  @HttpCode(200)
  @VendorScoped()
  @ApiOkResponse({ type: BookOrderDto })
  confirm(
    @CurrentVendor() vendorId: string,
    @Param('id', uuidPipe) id: string,
    @Body() dto: ConfirmBookOrderDto,
  ): Promise<BookOrderDto> {
    return this.orders.confirm(vendorId, id, dto);
  }

  @Post('orders/:id/deliver')
  @HttpCode(200)
  @VendorScoped()
  @ApiOkResponse({ type: BookOrderDto })
  deliver(
    @CurrentVendor() vendorId: string,
    @Param('id', uuidPipe) id: string,
    @Body() dto: DeliverBookOrderDto,
  ): Promise<BookOrderDto> {
    return this.orders.deliver(vendorId, id, dto);
  }
}

// ───────────── 總部統計 ─────────────

@ApiTags('books')
@Controller('book-stats')
export class BookStatsController {
  constructor(private readonly stats: BookStatsService) {}

  @Get()
  @HqOnly()
  @ApiOkResponse({ type: [BookStatsRowDto] })
  byBranch(@Query() q: BookStatsQueryDto): Promise<BookStatsRowDto[]> {
    return this.stats.byBranch(q.term);
  }

  @Get('export.xlsx')
  @HqOnly()
  @ApiProduces(XLSX)
  @ApiOkResponse({ description: '各分校書務統計 Excel' })
  async xlsx(@Query() q: BookStatsQueryDto, @Res() res: Response): Promise<void> {
    const rows = await this.stats.byBranch(q.term);
    const file = await buildXlsx(
      `${q.term} 書務統計`,
      [
        { header: '分校', width: 16, value: (r) => r.branchName },
        { header: '團隊', width: 18, value: (r) => r.teamName },
        { header: '年級', width: 8, value: (r) => r.grade },
        { header: '書名', width: 30, value: (r) => r.title },
        { header: '叫書', width: 8, value: (r) => r.initial },
        { header: '補書', width: 8, value: (r) => r.restock },
        { header: '發書', width: 8, value: (r) => r.issued },
      ],
      rows,
    );
    sendXlsx(res, `書務統計-${q.term}.xlsx`, file);
  }
}
