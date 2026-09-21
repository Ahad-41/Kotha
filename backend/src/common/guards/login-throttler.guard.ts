import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * Login-specific tracker: IP+email, so a credential-stuffing attempt against
 * one account doesn't get to retry indefinitely just by spreading across
 * source IPs it doesn't control, while still not penalizing an IP shared by
 * unrelated users (NAT, office network) hitting different accounts.
 *
 * Disabled under NODE_ENV=test — see UserAwareThrottlerGuard for why.
 */
@Injectable()
export class LoginThrottlerGuard extends ThrottlerGuard {
  canActivate(context: ExecutionContext): Promise<boolean> {
    if (process.env.NODE_ENV === 'test') {
      return Promise.resolve(true);
    }
    return super.canActivate(context);
  }

  // Signature fixed by ThrottlerGuard.getTracker's own type.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const email =
      typeof req.body?.email === 'string' ? req.body.email.toLowerCase() : '';
    return `${req.ip}:${email}`;
  }
}
