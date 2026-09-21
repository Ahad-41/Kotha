import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * Throttles by user id when the request is authenticated (JwtAuthGuard runs
 * first as it's registered before this guard), falling back to IP for
 * anonymous routes (signup/login/refresh).
 *
 * Disabled under NODE_ENV=test: e2e specs fire many rapid signups/uploads
 * against a single shared IP/user, which would otherwise trip these limits
 * and fail tests that have nothing to do with rate limiting.
 */
@Injectable()
export class UserAwareThrottlerGuard extends ThrottlerGuard {
  canActivate(context: ExecutionContext): Promise<boolean> {
    if (process.env.NODE_ENV === 'test') {
      return Promise.resolve(true);
    }
    return super.canActivate(context);
  }

  // Signature fixed by ThrottlerGuard.getTracker's own type.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  protected async getTracker(req: Record<string, any>): Promise<string> {
    return req.user?.id ?? req.ip;
  }
}
