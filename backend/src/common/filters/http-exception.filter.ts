import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { PinoLogger } from 'nestjs-pino';

const STATUS_TO_CODE: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'VALIDATION_FAILED',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'FILE_TOO_LARGE',
  [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: 'UNSUPPORTED_MEDIA',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'AUDIO_TOO_LONG',
  [HttpStatus.TOO_MANY_REQUESTS]: 'RATE_LIMITED',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'ML_UNAVAILABLE',
};

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: PinoLogger) {
    this.logger.setContext(HttpExceptionFilter.name);
  }

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    let message = 'Internal server error';
    let details: unknown[] = [];
    let code = STATUS_TO_CODE[status] ?? 'INTERNAL';

    if (exception instanceof HttpException) {
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (typeof body === 'object' && body !== null) {
        const bodyObj = body as {
          message?: string | string[];
          error?: string;
          code?: string;
        };
        if (Array.isArray(bodyObj.message)) {
          message = 'Validation failed';
          details = bodyObj.message;
        } else if (typeof bodyObj.message === 'string') {
          message = bodyObj.message;
        }
        // Lets a thrown exception request a specific domain error code
        // (e.g. `new ConflictException({ code: 'PHONE_TAKEN', message: '...' })`)
        // instead of the coarse status-based default.
        if (typeof bodyObj.code === 'string') {
          code = bodyObj.code;
        }
      }
    } else if (exception instanceof Error) {
      message = exception.message;
    }

    if (status >= 500) {
      this.logger.error(
        { err: exception, path: request.url },
        'Unhandled exception',
      );
      code = 'INTERNAL';
      message = 'Internal server error';
      details = [];
    }

    if (response.headersSent) {
      return;
    }

    response.status(status).json({
      error: { code, message, details },
    });
  }
}
