import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ErrorCode } from '@erp/shared';

export const invalid = (message: string) =>
  new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, message });
export const notFound = (message: string) =>
  new NotFoundException({ code: ErrorCode.NOT_FOUND, message });
export const conflict = (message: string) =>
  new ConflictException({ code: ErrorCode.CONFLICT, message });
export const forbidden = (message: string) =>
  new ForbiddenException({ code: ErrorCode.FORBIDDEN, message });
export const unprocessable = (message: string) =>
  new UnprocessableEntityException({ code: ErrorCode.CONSTRAINT_VIOLATION, message });

/** 台北日期字串 → @db.Date 欄位。 */
export const dateOnly = (date: string) => new Date(`${date}T00:00:00.000Z`);
/** @db.Date 欄位 → 台北日期字串。 */
export const formatDate = (d: Date) => d.toISOString().slice(0, 10);
