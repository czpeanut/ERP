import { Module } from '@nestjs/common';
import { BookInventoryService } from './book-inventory.service';
import { BookListReminderJob } from './book-list-reminder.job';
import { BookOrdersService } from './book-orders.service';
import { BookStatsService } from './book-stats.service';
import {
  BookStatsController,
  BranchBooksController,
  TeamBooksController,
  VendorPortalController,
  VendorsController,
} from './books.controller';
import { BooksService } from './books.service';
import { VendorsService } from './vendors.service';

@Module({
  controllers: [
    VendorsController,
    TeamBooksController,
    BranchBooksController,
    VendorPortalController,
    BookStatsController,
  ],
  providers: [
    BooksService,
    VendorsService,
    BookOrdersService,
    BookInventoryService,
    BookStatsService,
    BookListReminderJob,
  ],
  exports: [BooksService],
})
export class BooksModule {}
