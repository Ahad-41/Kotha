import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ChatMessage,
  ChatOptions,
  LlmProvider,
  LlmUsage,
} from '../llm-provider.interface';

@Injectable()
export class OpenAiCompatibleProvider implements LlmProvider {
  readonly name = 'openai_compatible';
  private readonly logger = new Logger(OpenAiCompatibleProvider.name);

  constructor(private readonly configService: ConfigService) {}

  private get baseUrl(): string {
    return (
      this.configService.get<string>('OPENAI_COMPAT_BASE_URL') ||
      'https://api.openai.com/v1'
    ).replace(/\/+$/, '');
  }

  private get apiKey(): string {
    return this.configService.get<string>('OPENAI_COMPAT_API_KEY') || '';
  }

  private get defaultModel(): string {
    return this.configService.get<string>('LLM_MODEL') || 'gpt-4o-mini';
  }

  async *chat(
    messages: ChatMessage[],
    options?: ChatOptions,
  ): AsyncIterable<string> {
    const url = `${this.baseUrl}/chat/completions`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: options?.model || this.defaultModel,
        messages,
        stream: true,
        temperature: options?.temperature ?? 0.7,
        max_tokens: options?.maxTokens ?? 1000,
      }),
    });

    if (!response.ok || !response.body) {
      const err = await response.text();
      this.logger.error(`OpenAI chat error (${response.status}): ${err}`);
      throw new Error(`LLM chat failed with status ${response.status}`);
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
        if (data === '[DONE]') return;

        try {
          const parsed = JSON.parse(data);
          const token = parsed.choices?.[0]?.delta?.content;
          if (token) {
            yield token;
          }
        } catch {
          // ignore chunk parse errors
        }
      }
    }
  }

  async complete(
    prompt: string,
    options?: ChatOptions,
  ): Promise<{ text: string; usage?: LlmUsage }> {
    const url = `${this.baseUrl}/chat/completions`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: options?.model || this.defaultModel,
        messages: [{ role: 'user', content: prompt }],
        stream: false,
        temperature: options?.temperature ?? 0.3,
        max_tokens: options?.maxTokens ?? 1000,
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      this.logger.error(`OpenAI complete error (${response.status}): ${err}`);
      throw new Error(`LLM complete failed with status ${response.status}`);
    }

    const data = await response.json();
    const text = data.choices?.[0]?.message?.content || '';
    const usage = data.usage
      ? {
          inputTokens: data.usage.prompt_tokens,
          outputTokens: data.usage.completion_tokens,
        }
      : undefined;

    return { text, usage };
  }
}
