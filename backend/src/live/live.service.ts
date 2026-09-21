import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { createWriteStream, WriteStream } from 'fs';
import { mkdir, readFile, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { Model } from '@prisma/client';
import { pcm16ToWav } from '../common/audio/pcm-wav.util';
import { PrismaService } from '../common/prisma/prisma.service';
import { STORAGE_SERVICE, StorageService } from '../storage/storage.service';
import { LiveSessionState } from './live-session-state';

const LIVE_SAMPLE_RATE = 16000;

@Injectable()
export class LiveService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
  ) {}

  async getLiveModel(modelId: string): Promise<Model | null> {
    const model = await this.prisma.model.findUnique({
      where: { id: modelId },
    });
    if (!model || !model.isActive || !model.supportsStreaming) {
      return null;
    }
    return model;
  }

  async createSession(
    userId: string,
    modelId: string,
    roomId?: string,
  ): Promise<{ id: string }> {
    const session = await this.prisma.liveSession.create({
      data: { userId, modelId, roomId },
    });
    return { id: session.id };
  }

  async openSessionFiles(sessionId: string): Promise<{
    tmpDir: string;
    originalStream: WriteStream;
    enhancedStream: WriteStream;
  }> {
    const tmpDir = join(tmpdir(), `kotha-live-${sessionId}`);
    await mkdir(tmpDir, { recursive: true });
    return {
      tmpDir,
      originalStream: createWriteStream(join(tmpDir, 'original.pcm')),
      enhancedStream: createWriteStream(join(tmpDir, 'enhanced.pcm')),
    };
  }

  /** Closes the session's temp files and, if `save` is true, turns them into
   * a normal `AudioFile` row (source: 'live') so it shows up in the existing
   * `GET /audio`/`/history` with no API changes. Always cleans up the temp
   * dir either way. */
  async finalizeSession(
    state: LiveSessionState,
    save: boolean,
  ): Promise<string | undefined> {
    await Promise.all([
      closeStream(state.originalStream),
      closeStream(state.enhancedStream),
    ]);

    if (!save) {
      await rm(state.tmpDir, { recursive: true, force: true });
      return undefined;
    }

    const [originalPcm, enhancedPcm] = await Promise.all([
      readFile(join(state.tmpDir, 'original.pcm')),
      readFile(join(state.tmpDir, 'enhanced.pcm')),
    ]);

    const audioId = randomUUID();
    const originalWav = pcm16ToWav(originalPcm, LIVE_SAMPLE_RATE);
    const enhancedWav = pcm16ToWav(enhancedPcm, LIVE_SAMPLE_RATE);
    const originalKey = `users/${state.userId}/audio/${audioId}/original.wav`;
    const enhancedWavKey = `users/${state.userId}/audio/${audioId}/enhanced.wav`;

    await Promise.all([
      this.storage.put(originalKey, originalWav),
      this.storage.put(enhancedWavKey, enhancedWav),
    ]);

    const sha256 = createHash('sha256').update(originalWav).digest('hex');
    const durationSec = originalPcm.length / 2 / LIVE_SAMPLE_RATE;

    await this.prisma.audioFile.create({
      data: {
        id: audioId,
        userId: state.userId,
        title: 'Live session',
        source: 'live',
        originalKey,
        originalMime: 'audio/wav',
        originalBytes: BigInt(originalWav.length),
        enhancedWavKey,
        durationSec,
        sha256,
      },
    });

    await rm(state.tmpDir, { recursive: true, force: true });
    return audioId;
  }

  async endSession(
    sessionId: string,
    params: {
      avgLatencyMs: number | null;
      avgRtf: number | null;
      droppedFrames: number;
      audioId: string | undefined;
    },
  ): Promise<void> {
    await this.prisma.liveSession.update({
      where: { id: sessionId },
      data: {
        endedAt: new Date(),
        avgLatencyMs:
          params.avgLatencyMs !== null ? Math.round(params.avgLatencyMs) : null,
        avgRtf: params.avgRtf !== null ? params.avgRtf : null,
        droppedFrames: params.droppedFrames,
        audioId: params.audioId,
      },
    });
  }
}

function closeStream(stream: WriteStream): Promise<void> {
  return new Promise((resolve, reject) => {
    stream.once('error', reject);
    stream.end(() => resolve());
  });
}
