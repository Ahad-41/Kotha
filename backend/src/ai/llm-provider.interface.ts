export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatOptions {
  model?: string;
  maxTokens?: number;
  temperature?: number;
}

export interface LlmUsage {
  inputTokens?: number;
  outputTokens?: number;
}

export interface LlmProvider {
  readonly name: string;

  chat(messages: ChatMessage[], options?: ChatOptions): AsyncIterable<string>;

  complete(
    prompt: string,
    options?: ChatOptions,
  ): Promise<{ text: string; usage?: LlmUsage }>;
}
