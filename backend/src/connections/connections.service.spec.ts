import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ChatGateway } from '../chat/chat.gateway';
import { PrismaService } from '../common/prisma/prisma.service';
import { ConnectionsService } from './connections.service';

describe('ConnectionsService', () => {
  let service: ConnectionsService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mock PrismaService
  let prisma: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mock ChatGateway
  let chatGateway: any;

  beforeEach(async () => {
    prisma = {
      user: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
      },
      connection: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
      },
      conversation: {
        findFirst: jest.fn(),
      },
    };

    chatGateway = {
      emitToUser: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        ConnectionsService,
        { provide: PrismaService, useValue: prisma },
        { provide: ChatGateway, useValue: chatGateway },
      ],
    }).compile();

    service = moduleRef.get(ConnectionsService);
  });

  describe('sendRequest', () => {
    it('throws BadRequestException if sending request to oneself', async () => {
      await expect(service.sendRequest('u1', 'u1')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('throws NotFoundException if target user does not exist', async () => {
      prisma.user.findFirst.mockResolvedValue(null);

      await expect(service.sendRequest('u1', 'u2')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('creates a new pending connection and emits socket event', async () => {
      prisma.user.findFirst.mockResolvedValue({
        id: 'u2',
        name: 'Bob',
        email: 'bob@example.com',
        avatarKey: null,
        isAi: false,
      });
      prisma.user.findUnique.mockResolvedValue({
        id: 'u1',
        name: 'Alice',
        email: 'alice@example.com',
        avatarKey: null,
        isAi: false,
      });
      prisma.connection.findFirst.mockResolvedValue(null);
      prisma.connection.create.mockResolvedValue({
        id: 'conn-1',
        requesterId: 'u1',
        receiverId: 'u2',
        status: 'pending',
        createdAt: new Date(),
      });

      const result = await service.sendRequest('u1', 'u2');

      expect(result.id).toBe('conn-1');
      expect(result.status).toBe('pending');
      expect(chatGateway.emitToUser).toHaveBeenCalledWith(
        'u2',
        'connection.request',
        expect.objectContaining({ id: 'conn-1' }),
      );
    });

    it('throws ConflictException if already connected', async () => {
      prisma.user.findFirst.mockResolvedValue({ id: 'u2', isAi: false });
      prisma.connection.findFirst.mockResolvedValue({
        id: 'conn-1',
        status: 'accepted',
      });

      await expect(service.sendRequest('u1', 'u2')).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('acceptRequest', () => {
    it('accepts a pending request and emits socket notification', async () => {
      prisma.connection.findUnique.mockResolvedValue({
        id: 'req-1',
        requesterId: 'u1',
        receiverId: 'u2',
        status: 'pending',
        requester: {
          id: 'u1',
          name: 'Alice',
          email: 'alice@example.com',
          avatarKey: null,
          isAi: false,
        },
        receiver: {
          id: 'u2',
          name: 'Bob',
          email: 'bob@example.com',
          avatarKey: null,
          isAi: false,
        },
      });
      prisma.connection.update.mockResolvedValue({
        id: 'req-1',
        status: 'accepted',
        updatedAt: new Date(),
        requester: {
          id: 'u1',
          name: 'Alice',
          email: 'alice@example.com',
          avatarKey: null,
          isAi: false,
        },
        receiver: {
          id: 'u2',
          name: 'Bob',
          email: 'bob@example.com',
          avatarKey: null,
          isAi: false,
        },
      });

      const result = await service.acceptRequest('u2', 'req-1');

      expect(result.status).toBe('accepted');
      expect(chatGateway.emitToUser).toHaveBeenCalledWith(
        'u1',
        'connection.accepted',
        expect.objectContaining({ connectionId: 'req-1' }),
      );
    });

    it('throws NotFoundException if request does not belong to user', async () => {
      prisma.connection.findUnique.mockResolvedValue({
        id: 'req-1',
        receiverId: 'u3',
        status: 'pending',
      });

      await expect(service.acceptRequest('u2', 'req-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('getFriends', () => {
    it('returns accepted friends and attaches existing conversation ID', async () => {
      prisma.connection.findMany.mockResolvedValue([
        {
          id: 'conn-1',
          requesterId: 'u1',
          receiverId: 'u2',
          status: 'accepted',
          updatedAt: new Date(),
          requester: { id: 'u1', name: 'Alice', email: 'alice@example.com' },
          receiver: {
            id: 'u2',
            name: 'Bob',
            email: 'bob@example.com',
            avatarKey: null,
            isAi: false,
          },
        },
      ]);
      prisma.conversation.findFirst.mockResolvedValue({ id: 'conv-123' });

      const friends = await service.getFriends('u1');

      expect(friends).toHaveLength(1);
      expect(friends[0].id).toBe('u2');
      expect(friends[0].name).toBe('Bob');
      expect(friends[0].conversationId).toBe('conv-123');
    });
  });
});
