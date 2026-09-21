import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { resolveSocketUser } from '../common/ws/resolve-socket-user';

export interface JobUpdatedPayload {
  jobId: string;
  audioId: string;
  status: string;
  error: string | null;
}

@WebSocketGateway({
  namespace: '/ws',
  cors: { origin: true, credentials: true },
})
export class JobsGateway implements OnGatewayConnection {
  @WebSocketServer()
  private server!: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  handleConnection(client: Socket): void {
    const payload = resolveSocketUser(client, this.jwtService, {
      secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
    });
    if (!payload) {
      client.disconnect(true);
      return;
    }
    client.join(`user:${payload.sub}`);
  }

  emitJobUpdated(userId: string, payload: JobUpdatedPayload): void {
    this.server.to(`user:${userId}`).emit('job.updated', payload);
  }
}
