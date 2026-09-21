import { Test } from '@nestjs/testing';
import { AiService } from '../ai/ai.service';
import { RequestUser } from '../common/types/request-user.type';
import { ChatController } from './chat.controller';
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

    const moduleRef = await Test.createTestingModule({
      controllers: [ChatController],
      providers: [
        { provide: ChatService, useValue: {} },
        { provide: AiService, useValue: aiService },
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
});
