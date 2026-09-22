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
}
