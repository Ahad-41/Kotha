import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { resolveSocketUser } from '../common/ws/resolve-socket-user';
import { ChatService } from './chat.service';

@Injectable()
@WebSocketGateway({
  namespace: '/ws',
  cors: { origin: '*' },
})
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(ChatGateway.name);
  private readonly messageRates = new Map<
    string,
    { count: number; resetAt: number }
  >();

  constructor(
    private readonly jwtService: JwtService,
    private readonly chatService: ChatService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    const payload = resolveSocketUser(client, this.jwtService);
    if (!payload) {
      this.logger.debug(
        `Socket ${client.id} rejected: missing or invalid token`,
      );
      client.disconnect(true);
      return;
    }

    client.data.userId = payload.sub;
    client.data.email = payload.email;

    // Join user's personal room
    await client.join(`user:${payload.sub}`);
    this.logger.debug(`Socket ${client.id} connected for user ${payload.sub}`);
  }

  handleDisconnect(client: Socket): void {
    this.messageRates.delete(client.id);
    this.logger.debug(`Socket ${client.id} disconnected`);
  }

  @SubscribeMessage('room.join')
  async handleRoomJoin(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { conversationId: string },
  ) {
    const userId = client.data.userId as string;
    if (!userId || !data.conversationId) return;

    try {
      await this.chatService.ensureMember(userId, data.conversationId);
      await client.join(`conv:${data.conversationId}`);
      this.logger.debug(
        `User ${userId} joined room conv:${data.conversationId}`,
      );
    } catch {
      // not a member, ignore
    }
  }

  @SubscribeMessage('typing')
  handleTyping(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { conversationId: string; isTyping: boolean },
  ) {
    const userId = client.data.userId as string;
    if (!userId || !data.conversationId) return;

    const now = Date.now();
    if (client.data.lastTypingAt && now - client.data.lastTypingAt < 250) {
      return; // prevent spamming typing broadcasts
    }
    client.data.lastTypingAt = now;

    client.to(`conv:${data.conversationId}`).emit('typing', {
      conversationId: data.conversationId,
      userId,
      isTyping: Boolean(data.isTyping),
    });
  }

  @SubscribeMessage('message.send')
  async handleMessageSend(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    data: {
      conversationId: string;
      type: 'text' | 'voice';
      body?: string;
      audioId?: string;
      autoClean?: boolean;
    },
  ) {
    const userId = client.data.userId as string;
    if (!userId || !data.conversationId) return;

    // Guard against oversized payload flooding
    if (data.body && typeof data.body === 'string' && data.body.length > 5000) {
      client.emit('message.error', {
        conversationId: data.conversationId,
        error: 'Message body cannot exceed 5000 characters',
      });
      return;
    }

    // Rate limiting: max 10 messages per 5 seconds per socket
    const now = Date.now();
    const rate = this.messageRates.get(client.id) ?? {
      count: 0,
      resetAt: now + 5000,
    };
    if (now > rate.resetAt) {
      rate.count = 1;
      rate.resetAt = now + 5000;
    } else {
      rate.count++;
      if (rate.count > 10) {
        client.emit('message.error', {
          conversationId: data.conversationId,
          error:
            'Rate limit exceeded: Please wait a moment before sending more messages',
        });
        return;
      }
    }
    this.messageRates.set(client.id, rate);

    try {
      const message = await this.chatService.createMessage(
        userId,
        data.conversationId,
        {
          type: data.type,
          body: data.body,
          audioId: data.audioId,
          autoClean: data.autoClean,
        },
      );

      // Broadcast new message to conversation room and notify members in inbox
      this.server
        .to(`conv:${data.conversationId}`)
        .emit('message.new', message);

      const members = await this.chatService.getConversationMembers(
        data.conversationId,
      );
      for (const member of members) {
        this.server.to(`user:${member.id}`).emit('conversation.update', {
          conversationId: data.conversationId,
          lastMessage: message,
        });
      }

      // Check if message mentions @ai or is addressing the AI
      const isAiTrigger =
        message.body &&
        (message.body.includes('@ai') || message.body.includes('@kotha'));

      if (isAiTrigger) {
        // Stream AI response tokens
        const prompt = message.body as string;
        await this.chatService.handleAiMessageStream(
          data.conversationId,
          prompt,
          userId,
          (token) => {
            this.server.to(`conv:${data.conversationId}`).emit('ai.token', {
              conversationId: data.conversationId,
              token,
              done: false,
            });
          },
        );

        this.server.to(`conv:${data.conversationId}`).emit('ai.token', {
          conversationId: data.conversationId,
          token: '',
          done: true,
        });

        // Re-fetch and broadcast new messages to sync final message object
        const messages = await this.chatService.getMessages(
          userId,
          data.conversationId,
          undefined,
          1,
        );
        if (messages.length > 0) {
          this.server
            .to(`conv:${data.conversationId}`)
            .emit('message.new', messages[0]);
        }
      }
    } catch (error) {
      client.emit('message.error', {
        conversationId: data.conversationId,
        error: (error as Error).message,
      });
    }
  }

  async broadcastNewMessage(conversationId: string, message: unknown) {
    this.server?.to(`conv:${conversationId}`).emit('message.new', message);
    try {
      const members =
        await this.chatService.getConversationMembers(conversationId);
      for (const member of members) {
        this.server?.to(`user:${member.id}`).emit('conversation.update', {
          conversationId,
          lastMessage: message,
        });
      }
    } catch {
      // ignore
    }
  }

  emitToUser(userId: string, event: string, payload: unknown) {
    this.server?.to(`user:${userId}`).emit(event, payload);
  }
}
