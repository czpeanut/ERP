import { Controller, Get, HttpCode, NotFoundException, Param, Post } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ErrorCode } from '@erp/shared';
import { uuidPipe } from '../http/uuid-pipe';
import { Authenticated, CurrentUser, HqOnly } from '../auth/access.decorators';
import type { AuthUser } from '../auth/auth-user';
import { JobsService } from './jobs.service';
import { JobRunDto, NotificationDto, NotificationInboxDto } from './notifications.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@Controller()
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly jobs: JobsService,
  ) {}

  @Get('me/notifications')
  @Authenticated()
  @ApiOkResponse({ type: NotificationInboxDto })
  inbox(@CurrentUser() user: AuthUser): Promise<NotificationInboxDto> {
    return this.notifications.inbox(user.id);
  }

  @Post('me/notifications/:id/read')
  @HttpCode(200)
  @Authenticated()
  @ApiOkResponse({ type: NotificationDto })
  read(@CurrentUser() user: AuthUser, @Param('id', uuidPipe) id: string): Promise<NotificationDto> {
    return this.notifications.markRead(user.id, id);
  }

  @Post('me/notifications/read-all')
  @HttpCode(204)
  @Authenticated()
  @ApiNoContentResponse()
  readAll(@CurrentUser() user: AuthUser): Promise<void> {
    return this.notifications.markAllRead(user.id);
  }

  /** 總部手動執行排程（例如寄信、提醒），方便測試。 */
  @Get('admin/jobs')
  @HqOnly()
  @ApiOkResponse({ type: [String] })
  jobNames(): string[] {
    return this.jobs.names();
  }

  @Post('admin/jobs/:name/run')
  @HttpCode(200)
  @HqOnly()
  @ApiOkResponse({ type: JobRunDto })
  async runJob(@Param('name') name: string): Promise<JobRunDto> {
    if (!this.jobs.names().includes(name)) {
      throw new NotFoundException({ code: ErrorCode.NOT_FOUND, message: '找不到這個排程' });
    }
    return { name, processed: await this.jobs.runNow(name) };
  }
}
