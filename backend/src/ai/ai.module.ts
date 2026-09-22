import { Module } from '@nestjs/common';
import { PrismaModule } from '../common/prisma/prisma.module';
import { AiService } from './ai.service';
import { LangChainAgentService } from './langchain-agent.service';
import { AnthropicProvider } from './providers/anthropic.provider';
import { MockLlmProvider } from './providers/mock.provider';
import { OpenAiCompatibleProvider } from './providers/openai-compatible.provider';

@Module({
  imports: [PrismaModule],
  providers: [
    AiService,
    LangChainAgentService,
    AnthropicProvider,
    OpenAiCompatibleProvider,
    MockLlmProvider,
  ],
  exports: [AiService, LangChainAgentService],
})
export class AiModule {}
