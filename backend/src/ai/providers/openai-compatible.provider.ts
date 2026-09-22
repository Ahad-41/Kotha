import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ChatMessage,
  ChatOptions,
  LlmProvider,
  LlmUsage,
} from '../llm-provider.interface';

export interface OpenAiCompatibleConfig {
  name: string;
  baseUrl: string;
  apiKey: string;
  defaultModel: string;
}

@Injectable()
export class OpenAiCompatibleProvider implements LlmProvider {
  readonly name: string;
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly defaultModel: string;
  private readonly logger: Logger;

  constructor(
    @Optional() private readonly configService?: ConfigService,
    @Optional() config?: OpenAiCompatibleConfig,
  ) {
    if (config) {
      this.name = config.name;
      this.baseUrl = config.baseUrl.replace(/\/+$/, '');
      this.apiKey = config.apiKey;
      this.defaultModel = config.defaultModel;
    } else {
      this.name = 'openai_compatible';
      this.baseUrl = (
        this.configService?.get<string>('OPENAI_COMPAT_BASE_URL') ||
        'https://api.openai.com/v1'
      ).replace(/\/+$/, '');
      this.apiKey =
        this.configService?.get<string>('OPENAI_COMPAT_API_KEY') || '';
      this.defaultModel =
        this.configService?.get<string>('LLM_MODEL') || 'gpt-4o-mini';
    }
    this.logger = new Logger(`OpenAiCompatibleProvider[${this.name}]`);
  }

  async *chat(
    messages: ChatMessage[],
    options?: ChatOptions,
  ): AsyncIterable<string> {
    const url = `${this.baseUrl}/chat/completions`;
    const modelToUse = options?.model || this.defaultModel;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: modelToUse,
        messages,
        stream: true,
        temperature: options?.temperature ?? 0.7,
        max_tokens: options?.maxTokens ?? 1000,
      }),
    });

    if (!response.ok || !response.body) {
      const err = await response.text();
      this.logger.error(
        `[${this.name}] chat error (${response.status}): ${err}`,
      );
      throw new Error(
        `[${this.name}] LLM chat failed with status ${response.status}`,
      );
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
    const modelToUse = options?.model || this.defaultModel;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: modelToUse,
        messages: [{ role: 'user', content: prompt }],
        stream: false,
        temperature: options?.temperature ?? 0.3,
        max_tokens: options?.maxTokens ?? 1000,
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      this.logger.error(
        `[${this.name}] complete error (${response.status}): ${err}`,
      );
      throw new Error(
        `[${this.name}] LLM complete failed with status ${response.status}`,
      );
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
