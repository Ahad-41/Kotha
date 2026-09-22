import { FallbackProvider } from './fallback.provider';
import { LlmProvider } from '../llm-provider.interface';

describe('FallbackProvider', () => {
  it('returns result from the first provider if it succeeds', async () => {
    const p1: LlmProvider = {
      name: 'mistral',
      chat: jest.fn(),
      complete: jest.fn().mockResolvedValue({ text: 'Reply from mistral' }),
    };
    const p2: LlmProvider = {
      name: 'google_ai_studio',
      chat: jest.fn(),
      complete: jest.fn().mockResolvedValue({ text: 'Reply from gemini' }),
    };

    const fallback = new FallbackProvider([p1, p2]);
    const res = await fallback.complete('test');

    expect(res.text).toBe('Reply from mistral');
    expect(p1.complete).toHaveBeenCalled();
    expect(p2.complete).not.toHaveBeenCalled();
    expect(fallback.lastSuccessfulProvider).toBe('mistral');
  });

  it('fails over to second provider if the first provider throws', async () => {
    const p1: LlmProvider = {
      name: 'mistral',
      chat: jest.fn(),
      complete: jest
        .fn()
        .mockRejectedValue(new Error('Rate limit exceeded (429)')),
    };
    const p2: LlmProvider = {
      name: 'google_ai_studio',
      chat: jest.fn(),
      complete: jest.fn().mockResolvedValue({ text: 'Reply from gemini' }),
    };

    const fallback = new FallbackProvider([p1, p2]);
    const res = await fallback.complete('test');

    expect(res.text).toBe('Reply from gemini');
    expect(p1.complete).toHaveBeenCalled();
    expect(p2.complete).toHaveBeenCalled();
    expect(fallback.lastSuccessfulProvider).toBe('google_ai_studio');
  });

  it('fails over during chat streaming if first provider fails before yielding', async () => {
    const p1: LlmProvider = {
      name: 'mistral',
      chat: jest.fn().mockImplementation(async function* () {
        throw new Error('Connection refused');
      }),
      complete: jest.fn(),
    };
    const p2: LlmProvider = {
      name: 'google_ai_studio',
      chat: jest.fn().mockImplementation(async function* () {
        yield 'Hello ';
        yield 'from Gemini';
      }),
      complete: jest.fn(),
    };

    const fallback = new FallbackProvider([p1, p2]);
    const tokens: string[] = [];
    for await (const token of fallback.chat([
      { role: 'user', content: 'hi' },
    ])) {
      tokens.push(token);
    }

    expect(tokens.join('')).toBe('Hello from Gemini');
    expect(fallback.lastSuccessfulProvider).toBe('google_ai_studio');
  });
});
