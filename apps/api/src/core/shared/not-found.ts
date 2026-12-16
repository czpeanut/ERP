import { NotFoundException } from '@nestjs/common';
import { ErrorCode } from '@erp/shared';

export function notFound(message: string): NotFoundException {
  return new NotFoundException({ code: ErrorCode.NOT_FOUND, message });
}
