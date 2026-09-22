import { ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AiService } from '../ai/ai.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { ChatService } from './chat.service';

describe('ChatService', () => {
  let service: ChatService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mock PrismaService
  let prisma: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mock AiService
  let aiService: any;

  beforeEach(async () => {
    prisma = {
      conversationMember: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      conversation: {
        create: jest.fn(),
        findFirst: jest.fn(),
      },
      message: {
        findMany: jest.fn(),
        create: jest.fn(),
        count: jest.fn(),
      },
      user: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
      },
      connection: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
      },
    };

    aiService = {
      getAiUser: jest
        .fn()
        .mockResolvedValue({ id: 'ai-user-id', name: 'Kotha AI' }),
      chatStream: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        ChatService,
        { provide: PrismaService, useValue: prisma },
        { provide: AiService, useValue: aiService },
      ],
    }).compile();

    service = moduleRef.get(ChatService);
  });

  describe('searchUsers', () => {
    it('searches users by query and marks messagable users', async () => {
      prisma.user.findMany.mockResolvedValue([
        {
          id: 'u2',
          name: 'Alice',
          email: 'alice@example.com',
          avatarKey: null,
          isAi: false,
          messagePermission: 'everyone',
        },
      ]);
      prisma.connection.findMany.mockResolvedValue([
        { id: 'c1', requesterId: 'u1', receiverId: 'u2', status: 'accepted' },
      ]);

      const results = await service.searchUsers('u1', 'ali');

      expect(results).toHaveLength(1);
      expect(results[0].name).toBe('Alice');
      expect(results[0].canMessage).toBe(true);
      expect(results[0].connectionStatus).toBe('connected');
      expect(results[0]).not.toHaveProperty('messagePermission');
    });

    it('matches name by contains but email/phone only by exact value', async () => {
      prisma.user.findMany.mockResolvedValue([]);

      await service.searchUsers('u1', '017');

      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: [
              { name: { contains: '017', mode: 'insensitive' } },
              { email: { equals: '017', mode: 'insensitive' } },
              { phone: { equals: '017' } },
            ],
          }),
        }),
      );
    });

    it('marks an unconnected user as not messagable when no conversation exists yet', async () => {
      prisma.user.findMany.mockResolvedValue([
        {
          id: 'u3',
          name: 'Bob',
          email: 'bob@example.com',
          avatarKey: null,
          isAi: false,
          messagePermission: 'everyone',
        },
      ]);
      prisma.connection.findMany.mockResolvedValue([]);
      prisma.conversation.findFirst.mockResolvedValue(null);

      const results = await service.searchUsers('u1', 'bob');

      expect(results[0].canMessage).toBe(false);
      expect(results[0].connectionStatus).toBe('none');
    });

    it('marks a restricted user as messagable when a conversation already exists', async () => {
      prisma.user.findMany.mockResolvedValue([
        {
          id: 'u3',
          name: 'Bob',
          email: 'bob@example.com',
          avatarKey: null,
          isAi: false,
          messagePermission: 'everyone',
        },
      ]);
      prisma.conversation.findFirst.mockResolvedValue({ id: 'conv-existing' });

      const results = await service.searchUsers('u1', 'bob');

      expect(results[0].canMessage).toBe(true);
    });
  });

  describe('createConversation', () => {
    it('creates a direct conversation when users are connected', async () => {
      prisma.conversation.findFirst.mockResolvedValue(null);
      prisma.user.findUnique.mockResolvedValue({
        messagePermission: 'everyone',
        isAi: false,
      });
      prisma.connection.findFirst.mockResolvedValue({
        id: 'conn-1',
        status: 'accepted',
      });
      prisma.conversation.create.mockResolvedValue({
        id: 'conv-1',
        type: 'direct',
        members: [{ user: { id: 'u1' } }, { user: { id: 'u2' } }],
        createdAt: new Date(),
      });

      const conv = await service.createConversation('u1', {
        type: 'direct',
        memberIds: ['u2'],
      });

      expect(conv.id).toBe('conv-1');
      expect(conv.members).toHaveLength(2);
    });

    it('rejects a brand-new direct contact when users are not connected', async () => {
      prisma.conversation.findFirst.mockResolvedValue(null);
      prisma.user.findUnique.mockResolvedValue({
        messagePermission: 'everyone',
        isAi: false,
      });
      prisma.connection.findFirst.mockResolvedValue(null);

      await expect(
        service.createConversation('u1', { type: 'direct', memberIds: ['u2'] }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.conversation.create).not.toHaveBeenCalled();
    });

    it('returns the existing conversation even if the recipient later became restricted', async () => {
      const existing = {
        id: 'conv-existing',
        type: 'direct',
        title: null,
        createdAt: new Date(),
        members: [{ user: { id: 'u1' } }, { user: { id: 'u2' } }],
      };
      prisma.conversation.findFirst.mockResolvedValue(existing);

      const conv = await service.createConversation('u1', {
        type: 'direct',
        memberIds: ['u2'],
      });

      expect(conv.id).toBe('conv-existing');
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
      expect(prisma.conversation.create).not.toHaveBeenCalled();
    });
  });
});
