import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { ErrorCode, type ErrorResponse } from '@erp/shared';
import { mapDatabaseError } from './db-error';

const STATUS_CODES: Record<number, ErrorCode> = {
  400: ErrorCode.VALIDATION_FAILED,
  401: ErrorCode.UNAUTHENTICATED,
  403: ErrorCode.FORBIDDEN,
  404: ErrorCode.NOT_FOUND,
  409: ErrorCode.CONFLICT,
  422: ErrorCode.CONSTRAINT_VIOLATION,
};

/**
 * 全域錯誤處理：所有錯誤都轉成 ErrorResponse（{ statusCode, code, message, details? }）。
 *
 * 模組要回傳特定錯誤碼時，丟出 `new ConflictException({ code: ErrorCode.X, message: '...' })`
 * 這類 HttpException，body 中的 code 會被保留。
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const body = this.toErrorResponse(exception);
    if (body.statusCode >= 500) {
      this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    }
    res.status(body.statusCode).json(body);
  }

  toErrorResponse(exception: unknown): ErrorResponse {
    if (exception instanceof HttpException) return fromHttpException(exception);
    const db = mapDatabaseError(exception);
    if (db) return db;
    return { statusCode: 500, code: ErrorCode.INTERNAL, message: '系統發生錯誤，請稍後再試' };
  }
}

function fromHttpException(e: HttpException): ErrorResponse {
  const statusCode = e.getStatus();
  const raw = e.getResponse();
  const fallbackCode =
    STATUS_CODES[statusCode] ?? (statusCode >= 500 ? ErrorCode.INTERNAL : ErrorCode.CONFLICT);

  if (typeof raw === 'string') return { statusCode, code: fallbackCode, message: raw };

  const r = raw as {
    code?: string;
    message?: string | string[];
    details?: Record<string, unknown>;
  };
  // ValidationPipe 的錯誤：message 是陣列
  if (e instanceof BadRequestException && Array.isArray(r.message)) {
    return {
      statusCode,
      code: ErrorCode.VALIDATION_FAILED,
      message: '輸入資料有誤',
      details: { errors: r.message },
    };
  }
  const code =
    r.code && (Object.values(ErrorCode) as string[]).includes(r.code)
      ? (r.code as ErrorCode)
      : fallbackCode;
  const message = Array.isArray(r.message)
    ? r.message.join('；')
    : (r.message ?? HttpStatus[statusCode] ?? '錯誤');
  return r.details
    ? { statusCode, code, message, details: r.details }
    : { statusCode, code, message };
}
