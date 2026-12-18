import { Global, Module } from '@nestjs/common';
import { EmailSenderJob } from './email-sender.job';
import { JobsService } from './jobs.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, JobsService, EmailSenderJob],
  exports: [NotificationsService, JobsService],
})
export class NotificationsModule {}
