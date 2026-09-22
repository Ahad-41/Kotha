import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Response } from 'express';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

@Injectable()
export class TimingInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const response = context.switchToHttp().getResponse<Response>();
    const start = process.hrtime.bigint();

    return next.handle().pipe(
      tap(() => {
        if (!response.headersSent) {
          const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
          response.setHeader('X-Response-Time', `${durationMs.toFixed(1)}ms`);
        }
      }),
    );
  }
}
