import { Logger } from '@nestjs/common';
import {
  ChatMessage,
  ChatOptions,
  LlmProvider,
  LlmUsage,
} from '../llm-provider.interface';

export class FallbackProvider implements LlmProvider {
  readonly name = 'fallback_chain';
  private readonly logger = new Logger(FallbackProvider.name);
  public lastSuccessfulProvider = 'unknown';

  constructor(private readonly providers: LlmProvider[]) {}

  async *chat(
    messages: ChatMessage[],
    options?: ChatOptions,
  ): AsyncIterable<string> {
    let lastError: Error | null = null;

    for (let i = 0; i < this.providers.length; i++) {
      const provider = this.providers[i];
      let hasYielded = false;

      try {
        const stream = provider.chat(messages, options);
        for await (const token of stream) {
          hasYielded = true;
          yield token;
        }
        this.lastSuccessfulProvider = provider.name;
        return;
      } catch (err) {
        lastError = err as Error;
        this.logger.warn(
          `Provider "${provider.name}" failed during chat: ${lastError.message}`,
        );

        // If tokens were already sent to the user, we cannot switch providers mid-stream
        if (hasYielded) {
          throw lastError;
        }

        if (i < this.providers.length - 1) {
          this.logger.log(
            `Failing over from "${provider.name}" to next provider: "${this.providers[i + 1].name}"...`,
          );
        }
      }
    }

    throw (
      lastError || new Error('All LLM providers in fallback chain failed.')
    );
  }

  async complete(
    prompt: string,
    options?: ChatOptions,
  ): Promise<{ text: string; usage?: LlmUsage }> {
    let lastError: Error | null = null;

    for (let i = 0; i < this.providers.length; i++) {
      const provider = this.providers[i];
      try {
        const result = await provider.complete(prompt, options);
        this.lastSuccessfulProvider = provider.name;
        return result;
      } catch (err) {
        lastError = err as Error;
        this.logger.warn(
          `Provider "${provider.name}" failed complete: ${lastError.message}`,
        );
        if (i < this.providers.length - 1) {
          this.logger.log(
            `Failing over from "${provider.name}" to next provider: "${this.providers[i + 1].name}"...`,
          );
        }
      }
    }

    throw (
      lastError || new Error('All LLM providers in fallback chain failed.')
    );
  }
}
