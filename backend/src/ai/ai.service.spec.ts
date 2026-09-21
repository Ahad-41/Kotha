import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../common/prisma/prisma.service';
import { AiService } from './ai.service';
import { AnthropicProvider } from './providers/anthropic.provider';
import { MockLlmProvider } from './providers/mock.provider';
import { OpenAiCompatibleProvider } from './providers/openai-compatible.provider';

describe('AiService', () => {
  let service: AiService;
  let prisma: {
    user: { findFirst: jest.Mock; upsert: jest.Mock };
    aiUsage: { count: jest.Mock; create: jest.Mock };
  };
  let mockProvider: MockLlmProvider;

  beforeEach(async () => {
    prisma = {
      user: { findFirst: jest.fn(), upsert: jest.fn() },
      aiUsage: { count: jest.fn().mockResolvedValue(0), create: jest.fn() },
    };
    mockProvider = new MockLlmProvider();

    const moduleRef = await Test.createTestingModule({
      providers: [
        AiService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string, def?: unknown) => {
              if (key === 'AI_DAILY_REQUEST_LIMIT') return 50;
              return def;
            }),
          },
        },
        { provide: PrismaService, useValue: prisma },
        { provide: AnthropicProvider, useValue: {} },
        { provide: OpenAiCompatibleProvider, useValue: {} },
        { provide: MockLlmProvider, useValue: mockProvider },
      ],
    }).compile();

    service = moduleRef.get(AiService);
  });

  it('summarizes a transcript using the provider', async () => {
    const summary = await service.summarizeTranscript(
      'Hello world. This is speech with noise removed.',
      'user-1',
      'en',
    );
    expect(summary).toBeTruthy();
    expect(prisma.aiUsage.create).toHaveBeenCalled();
  });

  describe('optimizeMessage', () => {
    it('rewrites the given text using the provider and records usage', async () => {
      const result = await service.optimizeMessage('ami valo achi', 'user-1');

      expect(result).toBeTruthy();
      expect(prisma.aiUsage.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ feature: 'message_optimize' }),
        }),
      );
    });

    it('enforces the daily usage limit like other AI features', async () => {
      prisma.aiUsage.count.mockResolvedValue(50);

      await expect(
        service.optimizeMessage('ami valo achi', 'user-1'),
      ).rejects.toThrow();
    });
  });

  describe('translateMessageToEnglish', () => {
    it('translates the given text using the provider and records usage', async () => {
      const result = await service.translateMessageToEnglish(
        'ami valo achi',
        'user-1',
      );

      expect(result).toBeTruthy();
      expect(prisma.aiUsage.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ feature: 'message_translate' }),
        }),
      );
    });

    it('enforces the daily usage limit like other AI features', async () => {
      prisma.aiUsage.count.mockResolvedValue(50);

      await expect(
        service.translateMessageToEnglish('ami valo achi', 'user-1'),
      ).rejects.toThrow();
    });
  });
});
