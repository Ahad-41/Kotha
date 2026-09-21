import { Module } from '@nestjs/common';
import { PrismaModule } from '../common/prisma/prisma.module';
import { AiService } from './ai.service';

import { AnthropicProvider } from './providers/anthropic.provider';
import { MockLlmProvider } from './providers/mock.provider';
import { OpenAiCompatibleProvider } from './providers/openai-compatible.provider';

@Module({
  imports: [PrismaModule],
  providers: [
    AiService,
    AnthropicProvider,
    OpenAiCompatibleProvider,
    MockLlmProvider,
  ],
  exports: [AiService],
})
export class AiModule {}
