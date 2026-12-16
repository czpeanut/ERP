import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ErrorCode, type ErrorResponse } from '@erp/shared';

/** 所有非 2xx 回應的格式（OpenAPI 用）。型別與 @erp/shared 的 ErrorResponse 相同。 */
export class ErrorResponseDto implements ErrorResponse {
  @ApiProperty({ example: 409 })
  statusCode!: number;

  @ApiProperty({
    enum: Object.values(ErrorCode),
    enumName: 'ErrorCode',
    example: 'SESSION_CONFLICT',
  })
  code!: ErrorCode;

  @ApiProperty({ example: '老師在這個時段已有其他課程' })
  message!: string;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    example: { constraint: 'sessions_teacher_no_overlap' },
  })
  details?: Record<string, unknown>;
}
