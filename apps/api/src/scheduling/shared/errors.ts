import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ErrorCode } from '@erp/shared';

/** 排課模組常用的錯誤（訊息為給使用者看的繁體中文）。 */
export const invalid = (message: string, details?: Record<string, unknown>) =>
  new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, message, details });

export const notFound = (message: string) =>
  new NotFoundException({ code: ErrorCode.NOT_FOUND, message });

export const conflict = (message: string, details?: Record<string, unknown>) =>
  new ConflictException({ code: ErrorCode.CONFLICT, message, details });

export const unprocessable = (message: string, details?: Record<string, unknown>) =>
  new UnprocessableEntityException({ code: ErrorCode.CONSTRAINT_VIOLATION, message, details });
