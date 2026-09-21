import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ChatMessage,
  ChatOptions,
  LlmProvider,
  LlmUsage,
} from '../llm-provider.interface';

@Injectable()
export class AnthropicProvider implements LlmProvider {
  readonly name = 'anthropic';
  private readonly logger = new Logger(AnthropicProvider.name);

  constructor(private readonly configService: ConfigService) {}

  private get apiKey(): string {
    return this.configService.get<string>('ANTHROPIC_API_KEY') || '';
  }

  private get defaultModel(): string {
    return (
      this.configService.get<string>('LLM_MODEL') || 'claude-3-5-haiku-20241022'
    );
  }

  async *chat(
    messages: ChatMessage[],
    options?: ChatOptions,
  ): AsyncIterable<string> {
    const systemMessage = messages.find((m) => m.role === 'system')?.content;
    const chatMessages = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role, content: m.content }));

    const url = 'https://api.anthropic.com/v1/messages';
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: options?.model || this.defaultModel,
        system: systemMessage,
        messages: chatMessages,
        stream: true,
        max_tokens: options?.maxTokens ?? 1000,
        temperature: options?.temperature ?? 0.7,
      }),
    });

    if (!response.ok || !response.body) {
      const err = await response.text();
      this.logger.error(`Anthropic chat error (${response.status}): ${err}`);
      throw new Error(`Anthropic chat failed with status ${response.status}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data:')) continue;
        const data = trimmed.replace(/^data:\s*/, '');
        try {
          const parsed = JSON.parse(data);
          if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
            yield parsed.delta.text;
          }
        } catch {
          // ignore parsing non-json stream events
        }
      }
    }
  }

  async complete(
    prompt: string,
    options?: ChatOptions,
  ): Promise<{ text: string; usage?: LlmUsage }> {
    const url = 'https://api.anthropic.com/v1/messages';
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: options?.model || this.defaultModel,
        messages: [{ role: 'user', content: prompt }],
        stream: false,
        max_tokens: options?.maxTokens ?? 1000,
        temperature: options?.temperature ?? 0.3,
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      this.logger.error(
        `Anthropic complete error (${response.status}): ${err}`,
      );
      throw new Error(
        `Anthropic complete failed with status ${response.status}`,
      );
    }

    const data = await response.json();
    const text = data.content?.[0]?.text || '';
    const usage = data.usage
      ? {
          inputTokens: data.usage.input_tokens,
          outputTokens: data.usage.output_tokens,
        }
      : undefined;

    return { text, usage };
  }
}
