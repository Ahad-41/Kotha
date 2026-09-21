import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  MlEnhanceResult,
  MlModelInfo,
  MlServiceError,
} from './ml-service.types';

@Injectable()
export class MlServiceClient {
  constructor(private readonly configService: ConfigService) {}

  private get baseUrl(): string {
    return this.configService.getOrThrow<string>('ML_SERVICE_URL');
  }

  private authHeaders(): Record<string, string> {
    const internalKey = this.configService.get<string>('ML_INTERNAL_KEY');
    return internalKey ? { 'X-Internal-Key': internalKey } : {};
  }

  async getModels(): Promise<MlModelInfo[]> {
    const response = await fetch(`${this.baseUrl}/v1/models`, {
      headers: this.authHeaders(),
    });
    if (!response.ok) {
      throw new MlServiceError(
        response.status,
        'INTERNAL',
        `ml-service /v1/models failed: ${response.status}`,
      );
    }
    return response.json();
  }

  async enhance(params: {
    wav: Buffer;
    model: string;
    strength: number;
    attnLimitDb?: number;
  }): Promise<MlEnhanceResult> {
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(params.wav)], { type: 'audio/wav' }),
      'input.wav',
    );
    form.append('model', params.model);
    form.append('strength', String(params.strength));
    if (params.attnLimitDb !== undefined) {
      form.append('attn_limit_db', String(params.attnLimitDb));
    }

    const response = await fetch(`${this.baseUrl}/v1/enhance`, {
      method: 'POST',
      body: form,
      headers: this.authHeaders(),
    });

    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as {
        error?: { code?: string; message?: string };
      } | null;
      throw new MlServiceError(
        response.status,
        body?.error?.code ?? 'INTERNAL',
        body?.error?.message ??
          `ml-service /v1/enhance failed: ${response.status}`,
      );
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    return {
      buffer,
      processingMs: Number(response.headers.get('x-processing-ms')),
      audioSeconds: Number(response.headers.get('x-audio-seconds')),
      rtf: Number(response.headers.get('x-rtf')),
    };
  }

  async transcribe(params: { wav: Buffer; language?: string }): Promise<{
    language: string;
    text: string;
    segments: Array<{ start: number; end: number; text: string }>;
  }> {
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(params.wav)], { type: 'audio/wav' }),
      'input.wav',
    );
    if (params.language) {
      form.append('language', params.language);
    }

    const response = await fetch(`${this.baseUrl}/v1/transcribe`, {
      method: 'POST',
      body: form,
      headers: this.authHeaders(),
    });

    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as {
        error?: { code?: string; message?: string };
      } | null;
      throw new MlServiceError(
        response.status,
        body?.error?.code ?? 'INTERNAL',
        body?.error?.message ??
          `ml-service /v1/transcribe failed: ${response.status}`,
      );
    }

    return response.json();
  }

  async getQuality(params: { beforeWav: Buffer; afterWav?: Buffer }): Promise<{
    before: {
      dnsmos: { sig: number; bak: number; ovr: number };
      snrDb: number;
    };
    after: {
      dnsmos: { sig: number; bak: number; ovr: number };
      snrDb: number;
    } | null;
    noiseType: string;
  }> {
    const form = new FormData();
    form.append(
      'before',
      new Blob([new Uint8Array(params.beforeWav)], { type: 'audio/wav' }),
      'before.wav',
    );
    if (params.afterWav) {
      form.append(
        'after',
        new Blob([new Uint8Array(params.afterWav)], { type: 'audio/wav' }),
        'after.wav',
      );
    }

    const response = await fetch(`${this.baseUrl}/v1/quality`, {
      method: 'POST',
      body: form,
      headers: this.authHeaders(),
    });

    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as {
        error?: { code?: string; message?: string };
      } | null;
      throw new MlServiceError(
        response.status,
        body?.error?.code ?? 'INTERNAL',
        body?.error?.message ??
          `ml-service /v1/quality failed: ${response.status}`,
      );
    }

    return response.json();
  }
}
