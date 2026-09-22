import { Test } from '@nestjs/testing';
import { AiService } from '../ai/ai.service';
import { RequestUser } from '../common/types/request-user.type';
import { ChatController } from './chat.controller';
import { ChatGateway } from './chat.gateway';
import { ChatService } from './chat.service';

describe('ChatController', () => {
  let controller: ChatController;
  let aiService: {
    optimizeMessage: jest.Mock;
    translateMessageToEnglish: jest.Mock;
  };

  const currentUser: RequestUser = {
    id: 'user-1',
    email: 'ahad@example.com',
    role: 'user',
  };

  beforeEach(async () => {
    aiService = {
      optimizeMessage: jest.fn().mockResolvedValue('Optimized text'),
      translateMessageToEnglish: jest.fn().mockResolvedValue('Translated text'),
    };

    const chatService = {
      assistantChatStream: jest
        .fn()
        .mockImplementation(async (_userId, _dto, onToken) => {
          onToken('Hello');
          onToken(' world');
            return {
              conversationId: 'c-1',
              messageId: 'm-1',
              reply: 'Hello world',
            };
          }),
    };

    const chatGateway = {
      broadcastNewMessage: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [ChatController],
      providers: [
        { provide: ChatService, useValue: chatService },
        { provide: AiService, useValue: aiService },
        { provide: ChatGateway, useValue: chatGateway },
      ],
    }).compile();

    controller = moduleRef.get(ChatController);
  });

  it('optimizeMessage delegates to AiService and wraps the result', async () => {
    const result = await controller.optimizeMessage(currentUser, {
      text: 'ami valo achi',
    });
    expect(aiService.optimizeMessage).toHaveBeenCalledWith(
      'ami valo achi',
      'user-1',
    );
    expect(result).toEqual({ text: 'Optimized text' });
  });

  it('translateMessage delegates to AiService and wraps the result', async () => {
    const result = await controller.translateMessage(currentUser, {
      text: 'ami valo achi',
    });
    expect(aiService.translateMessageToEnglish).toHaveBeenCalledWith(
      'ami valo achi',
      'user-1',
    );
    expect(result).toEqual({ text: 'Translated text' });
  });

  it('assistantChatStream writes SSE tokens and final payload to response', async () => {
    const written: string[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mock Response
    const mockRes: any = {
      setHeader: jest.fn(),
      flushHeaders: jest.fn(),
      write: jest.fn((chunk: string) => {
        written.push(chunk);
      }),
      end: jest.fn(),
    };

    await controller.assistantChatStream(
      currentUser,
      { message: 'Hello AI' },
      mockRes,
    );

    expect(mockRes.setHeader).toHaveBeenCalledWith(
      'Content-Type',
      'text/event-stream; charset=utf-8',
    );
    expect(mockRes.write).toHaveBeenCalledWith(
      `data: ${JSON.stringify({ token: 'Hello' })}\n\n`,
    );
    expect(mockRes.write).toHaveBeenCalledWith(
      `data: ${JSON.stringify({ token: ' world' })}\n\n`,
    );
    expect(mockRes.write).toHaveBeenCalledWith(
      `data: ${JSON.stringify({
        done: true,
        conversationId: 'c-1',
        messageId: 'm-1',
        reply: 'Hello world',
      })}\n\n`,
    );
    expect(mockRes.end).toHaveBeenCalled();
  });
});
