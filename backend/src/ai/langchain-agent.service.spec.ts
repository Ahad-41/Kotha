import { ConfigService } from '@nestjs/config';
import { LangChainAgentService } from './langchain-agent.service';

describe('LangChainAgentService', () => {
  it('initializes as unconfigured when no API keys are present', () => {
    const configService = {
      get: jest.fn().mockReturnValue(''),
    } as unknown as ConfigService;

    const service = new LangChainAgentService(configService);
    expect(service.isConfigured).toBe(false);
  });

  it('initializes as configured when Mistral key is present', () => {
    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'MISTRAL_API_KEY') return 'test-mistral-key';
        return '';
      }),
    } as unknown as ConfigService;

    const service = new LangChainAgentService(configService);
    expect(service.isConfigured).toBe(true);
  });

  it('generates a default title when unconfigured', async () => {
    const configService = {
      get: jest.fn().mockReturnValue(''),
    } as unknown as ConfigService;

    const service = new LangChainAgentService(configService);
    const title = await service.generateTitle('Speech enhancement question');
    expect(title).toBe('Speech enhancement question');
  });
});
