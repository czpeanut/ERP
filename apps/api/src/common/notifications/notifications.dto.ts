import { ApiProperty } from '@nestjs/swagger';

export class NotificationDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ description: '通知類型，例如 book_order.created' }) kind!: string;
  @ApiProperty() title!: string;
  @ApiProperty() body!: string;
  @ApiProperty({ type: String, nullable: true, description: '前端路徑' }) link!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) readAt!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

export class NotificationInboxDto {
  @ApiProperty({ description: '未讀數量' }) unread!: number;
  @ApiProperty({ type: [NotificationDto], description: '最近 30 則' }) items!: NotificationDto[];
}

export class JobRunDto {
  @ApiProperty() name!: string;
  @ApiProperty({ description: '這次處理的筆數' }) processed!: number;
}
