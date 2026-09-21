import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import WebSocket from 'ws';

export interface MlStreamStats {
  latencyMs: number;
  rtf: number;
}

export interface MlStreamErrorPayload {
  code: string;
  message: string;
}

export interface MlStreamHandlers {
  onAudio(frame: Buffer): void;
  onStats(stats: MlStreamStats): void;
  onError(error: MlStreamErrorPayload): void;
  onClose(code: number, reason: string): void;
}

/** One WebSocket connection to ml-service's `/v1/stream` for one live
 * session. Only the backend talks to ml-service (hard rule), so this is the
 * single place that opens that connection. */
export class MlStreamConnection {
  private readonly ws: WebSocket;

  constructor(
    wsBaseUrl: string,
    model: string,
    strength: number,
    internalKey: string | undefined,
    handlers: MlStreamHandlers,
  ) {
    const url = new URL('/v1/stream', wsBaseUrl);
    url.searchParams.set('model', model);
    url.searchParams.set('strength', String(strength));

    this.ws = new WebSocket(url, {
      headers: internalKey ? { 'X-Internal-Key': internalKey } : undefined,
    });

    this.ws.on('open', () => {
      this.ws.send(JSON.stringify({ sampleRate: 16000 }));
    });

    this.ws.on('message', (data: WebSocket.RawData, isBinary: boolean) => {
      if (isBinary) {
        handlers.onAudio(
          Buffer.isBuffer(data)
            ? data
            : Buffer.concat(Array.isArray(data) ? data : [Buffer.from(data)]),
        );
        return;
      }

      const parsed = JSON.parse(data.toString()) as
        | { type: 'stats'; latencyMs: number; rtf: number }
        | { error: MlStreamErrorPayload };
      if ('error' in parsed) {
        handlers.onError(parsed.error);
      } else {
        handlers.onStats({ latencyMs: parsed.latencyMs, rtf: parsed.rtf });
      }
    });

    this.ws.on('close', (code: number, reason: Buffer) => {
      handlers.onClose(code, reason.toString());
    });

    this.ws.on('error', (err: Error) => {
      handlers.onError({ code: 'INTERNAL', message: err.message });
    });
  }

  sendAudio(frame: Buffer): void {
    if (this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(frame);
    }
  }

  get bufferedAmount(): number {
    return this.ws.bufferedAmount;
  }

  close(): void {
    if (
      this.ws.readyState === WebSocket.OPEN ||
      this.ws.readyState === WebSocket.CONNECTING
    ) {
      this.ws.close();
    }
  }
}

@Injectable()
export class MlStreamClientFactory {
  constructor(private readonly configService: ConfigService) {}

  connect(
    model: string,
    strength: number,
    handlers: MlStreamHandlers,
  ): MlStreamConnection {
    const httpUrl = this.configService.getOrThrow<string>('ML_SERVICE_URL');
    const wsUrl = httpUrl.replace(/^http/, 'ws');
    const internalKey = this.configService.get<string>('ML_INTERNAL_KEY');
    return new MlStreamConnection(
      wsUrl,
      model,
      strength,
      internalKey,
      handlers,
    );
  }
}
