import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { ChatGateway } from '../chat/chat.gateway';

export interface FriendSummary {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  isAi: boolean;
  connectedAt: Date;
  conversationId: string | null;
}

const USER_FIELDS = {
  id: true,
  name: true,
  email: true,
  avatarKey: true,
  isAi: true,
};

@Injectable()
export class ConnectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly chatGateway: ChatGateway,
  ) {}

  async sendRequest(requesterId: string, receiverId: string) {
    if (requesterId === receiverId) {
      throw new BadRequestException('Cannot connect with yourself');
    }

    const receiver = await this.prisma.user.findFirst({
      where: { id: receiverId, deletedAt: null },
      select: USER_FIELDS,
    });

    if (!receiver) {
      throw new NotFoundException('User not found');
    }

    if (receiver.isAi) {
      throw new BadRequestException('Cannot send connection request to AI');
    }

    const requester = await this.prisma.user.findUnique({
      where: { id: requesterId },
      select: USER_FIELDS,
    });

    // Check existing connection in either direction
    const existing = await this.prisma.connection.findFirst({
      where: {
        OR: [
          { requesterId, receiverId },
          { requesterId: receiverId, receiverId: requesterId },
        ],
      },
    });

    if (existing) {
      if (existing.status === 'accepted') {
        throw new ConflictException({
          code: 'ALREADY_CONNECTED',
          message: 'You are already connected with this user',
        });
      }

      if (existing.status === 'pending') {
        if (existing.requesterId === requesterId) {
          throw new ConflictException({
            code: 'REQUEST_ALREADY_SENT',
            message: 'Connection request is already pending',
          });
        } else {
          // The other user already sent a request to me: auto-accept!
          const accepted = await this.prisma.connection.update({
            where: { id: existing.id },
            data: { status: 'accepted' },
            include: {
              requester: { select: USER_FIELDS },
              receiver: { select: USER_FIELDS },
            },
          });

          this.chatGateway.emitToUser(
            existing.requesterId,
            'connection.accepted',
            {
              connectionId: accepted.id,
              user: requester
                ? {
                    ...requester,
                    avatarUrl: requester.avatarKey
                      ? `/users/${requester.id}/avatar`
                      : null,
                  }
                : null,
            },
          );

          return {
            id: accepted.id,
            status: accepted.status,
            createdAt: accepted.createdAt,
            user: {
              ...receiver,
              avatarUrl: receiver.avatarKey
                ? `/users/${receiver.id}/avatar`
                : null,
            },
          };
        }
      }

      // If rejected, reuse the record and set back to pending
      const reRequested = await this.prisma.connection.update({
        where: { id: existing.id },
        data: {
          requesterId,
          receiverId,
          status: 'pending',
        },
      });

      this.notifyRequest(receiverId, reRequested.id, requester);

      return {
        id: reRequested.id,
        status: reRequested.status,
        createdAt: reRequested.createdAt,
        user: {
          ...receiver,
          avatarUrl: receiver.avatarKey ? `/users/${receiver.id}/avatar` : null,
        },
      };
    }

    const created = await this.prisma.connection.create({
      data: {
        requesterId,
        receiverId,
        status: 'pending',
      },
    });

    this.notifyRequest(receiverId, created.id, requester);

    return {
      id: created.id,
      status: created.status,
      createdAt: created.createdAt,
      user: {
        ...receiver,
        avatarUrl: receiver.avatarKey ? `/users/${receiver.id}/avatar` : null,
      },
    };
  }

  private notifyRequest(
    receiverId: string,
    requestId: string,
    requester: {
      id: string;
      name: string;
      email: string;
      avatarKey: string | null;
    } | null,
  ) {
    if (!requester) return;
    this.chatGateway.emitToUser(receiverId, 'connection.request', {
      id: requestId,
      createdAt: new Date(),
      user: {
        id: requester.id,
        name: requester.name,
        email: requester.email,
        avatarUrl: requester.avatarKey ? `/users/${requester.id}/avatar` : null,
      },
    });
  }

  async getRequests(userId: string) {
    const [incoming, outgoing] = await Promise.all([
      this.prisma.connection.findMany({
        where: { receiverId: userId, status: 'pending' },
        include: { requester: { select: USER_FIELDS } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.connection.findMany({
        where: { requesterId: userId, status: 'pending' },
        include: { receiver: { select: USER_FIELDS } },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      incoming: incoming.map((conn) => ({
        id: conn.id,
        createdAt: conn.createdAt,
        user: {
          id: conn.requester.id,
          name: conn.requester.name,
          email: conn.requester.email,
          avatarUrl: conn.requester.avatarKey
            ? `/users/${conn.requester.id}/avatar`
            : null,
          isAi: conn.requester.isAi,
        },
      })),
      outgoing: outgoing.map((conn) => ({
        id: conn.id,
        createdAt: conn.createdAt,
        user: {
          id: conn.receiver.id,
          name: conn.receiver.name,
          email: conn.receiver.email,
          avatarUrl: conn.receiver.avatarKey
            ? `/users/${conn.receiver.id}/avatar`
            : null,
          isAi: conn.receiver.isAi,
        },
      })),
    };
  }

  async acceptRequest(userId: string, requestId: string) {
    const connection = await this.prisma.connection.findUnique({
      where: { id: requestId },
      include: {
        requester: { select: USER_FIELDS },
        receiver: { select: USER_FIELDS },
      },
    });

    if (!connection || connection.receiverId !== userId) {
      throw new NotFoundException('Connection request not found');
    }

    if (connection.status !== 'pending') {
      throw new BadRequestException('Connection request is not pending');
    }

    const updated = await this.prisma.connection.update({
      where: { id: requestId },
      data: { status: 'accepted' },
      include: {
        requester: { select: USER_FIELDS },
        receiver: { select: USER_FIELDS },
      },
    });

    // Notify requester via socket
    this.chatGateway.emitToUser(connection.requesterId, 'connection.accepted', {
      connectionId: updated.id,
      user: {
        id: connection.receiver.id,
        name: connection.receiver.name,
        email: connection.receiver.email,
        avatarUrl: connection.receiver.avatarKey
          ? `/users/${connection.receiver.id}/avatar`
          : null,
      },
    });

    return {
      id: updated.id,
      status: updated.status,
      connectedAt: updated.updatedAt,
      user: {
        id: connection.requester.id,
        name: connection.requester.name,
        email: connection.requester.email,
        avatarUrl: connection.requester.avatarKey
          ? `/users/${connection.requester.id}/avatar`
          : null,
        isAi: connection.requester.isAi,
      },
    };
  }

  async rejectRequest(userId: string, requestId: string) {
    const connection = await this.prisma.connection.findUnique({
      where: { id: requestId },
    });

    if (!connection || connection.receiverId !== userId) {
      throw new NotFoundException('Connection request not found');
    }

    await this.prisma.connection.update({
      where: { id: requestId },
      data: { status: 'rejected' },
    });

    return { success: true };
  }

  async cancelRequest(userId: string, requestId: string) {
    const connection = await this.prisma.connection.findUnique({
      where: { id: requestId },
    });

    if (!connection || connection.requesterId !== userId) {
      throw new NotFoundException('Connection request not found');
    }

    await this.prisma.connection.delete({
      where: { id: requestId },
    });

    return { success: true };
  }

  async getFriends(userId: string): Promise<FriendSummary[]> {
    const connections = await this.prisma.connection.findMany({
      where: {
        OR: [{ requesterId: userId }, { receiverId: userId }],
        status: 'accepted',
      },
      include: {
        requester: { select: USER_FIELDS },
        receiver: { select: USER_FIELDS },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return Promise.all(
      connections.map(async (conn) => {
        const friend =
          conn.requesterId === userId ? conn.receiver : conn.requester;

        // Check if there is an existing direct conversation
        const conversation = await this.prisma.conversation.findFirst({
          where: {
            type: 'direct',
            AND: [
              { members: { some: { userId } } },
              { members: { some: { userId: friend.id } } },
            ],
          },
          select: { id: true },
        });

        return {
          id: friend.id,
          name: friend.name,
          email: friend.email,
          avatarUrl: friend.avatarKey ? `/users/${friend.id}/avatar` : null,
          isAi: friend.isAi,
          connectedAt: conn.updatedAt,
          conversationId: conversation ? conversation.id : null,
        };
      }),
    );
  }

  async removeFriend(userId: string, friendId: string) {
    const connection = await this.prisma.connection.findFirst({
      where: {
        OR: [
          { requesterId: userId, receiverId: friendId },
          { requesterId: friendId, receiverId: userId },
        ],
        status: 'accepted',
      },
    });

    if (!connection) {
      throw new NotFoundException('Friend connection not found');
    }

    await this.prisma.connection.delete({
      where: { id: connection.id },
    });

    return { success: true };
  }

  async areFriends(userA: string, userB: string): Promise<boolean> {
    const count = await this.prisma.connection.count({
      where: {
        OR: [
          { requesterId: userA, receiverId: userB },
          { requesterId: userB, receiverId: userA },
        ],
        status: 'accepted',
      },
    });

    return count > 0;
  }
}
