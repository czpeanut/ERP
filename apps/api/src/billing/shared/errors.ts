import { ConflictException, NotFoundException } from '@nestjs/common';
import { ErrorCode } from '@erp/shared';

export function notFound(message: string, details?: Record<string, unknown>): NotFoundException {
  return new NotFoundException({ code: ErrorCode.NOT_FOUND, message, details });
}

export function conflict(message: string, details?: Record<string, unknown>): ConflictException {
  return new ConflictException({ code: ErrorCode.CONFLICT, message, details });
}
