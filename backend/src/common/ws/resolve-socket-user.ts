import { JwtService } from '@nestjs/jwt';
import { Socket } from 'socket.io';
import { JwtPayload } from '../../auth/types/jwt-payload.type';

export function extractSocketToken(client: Socket): string | undefined {
  return (
    (client.handshake.auth?.token as string | undefined) ??
    (client.handshake.headers?.authorization?.replace(/^Bearer\s+/, '') as
      string | undefined) ??
    (client.handshake.query?.token as string | undefined)
  );
}

/** Verifies the socket's JWT (from handshake auth/header/query, in that
 * order) and returns its payload, or null if missing/invalid. Shared by
 * every gateway on the `/ws` namespace so each one doesn't re-implement the
 * same extraction/verification chain. */
export function resolveSocketUser(
  client: Socket,
  jwtService: JwtService,
  options?: { secret?: string },
): JwtPayload | null {
  const token = extractSocketToken(client);
  if (!token) {
    return null;
  }
  try {
    return jwtService.verify<JwtPayload>(
      token,
      options?.secret ? { secret: options.secret } : undefined,
    );
  } catch {
    return null;
  }
}
