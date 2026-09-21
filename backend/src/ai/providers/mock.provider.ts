import { Injectable, Logger } from '@nestjs/common';
import {
  ChatMessage,
  ChatOptions,
  LlmProvider,
  LlmUsage,
} from '../llm-provider.interface';

@Injectable()
export class MockLlmProvider implements LlmProvider {
  readonly name = 'mock';
  private readonly logger = new Logger(MockLlmProvider.name);

  async *chat(
    messages: ChatMessage[],
    _options?: ChatOptions,
  ): AsyncIterable<string> {
    this.logger.debug('MockLlmProvider chat called');
    const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
    const content = lastUserMsg?.content.toLowerCase() ?? '';

    let reply =
      'Hello! I am Kotha AI assistant. I can help answer questions and summarize or discuss your enhanced voice recordings.';
    if (content.includes('noise') || content.includes('dpdfnet')) {
      reply =
        'Kotha uses the DPDFNet neural speech enhancement engine to filter out background noise while preserving natural vocal clarity.';
    } else if (content.includes('summary') || content.includes('summarize')) {
      reply =
        'Key Points:\n• The recording was processed and enhanced.\n• Background noise was significantly suppressed.\n• Vocal clarity is maintained.';
    } else if (content.includes('bangla') || content.includes('বাংলা')) {
      reply =
        'আমি কথা (Kotha) এআই সহকারী। আপনার অডিও রেকর্ডিং স্পষ্ট করতে এবং কোনো প্রশ্ন থাকলে সাহায্য করতে প্রস্তুত।';
    }

    const words = reply.split(' ');
    for (const word of words) {
      yield word + ' ';
      await new Promise((r) => setTimeout(r, 20));
    }
  }

  async complete(
    _prompt: string,
    _options?: ChatOptions,
  ): Promise<{ text: string; usage?: LlmUsage }> {
    this.logger.debug('MockLlmProvider complete called');
    const text =
      'Key Highlights:\n- Clear speech enhancement with low latency\n- Maintained original speech timbre and reduced background noise\n- Action items: Review audio and share with team if needed.';
    return {
      text,
      usage: { inputTokens: 40, outputTokens: 35 },
    };
  }
}
