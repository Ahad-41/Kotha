import { randomUUID } from 'crypto';
import { stat } from 'fs/promises';
import { PrismaService } from '../common/prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { LiveSessionState } from './live-session-state';
import { LiveService } from './live.service';

describe('LiveService', () => {
  let service: LiveService;
  let prisma: {
    model: { findUnique: jest.Mock };
    liveSession: { create: jest.Mock; update: jest.Mock };
    audioFile: { create: jest.Mock };
  };
  let storage: { put: jest.Mock };

  beforeEach(() => {
    prisma = {
      model: { findUnique: jest.fn() },
      liveSession: {
        create: jest.fn().mockResolvedValue({ id: 'session-1' }),
        update: jest.fn(),
      },
      audioFile: { create: jest.fn() },
    };
    storage = { put: jest.fn().mockResolvedValue(undefined) };
    service = new LiveService(
      prisma as unknown as PrismaService,
      storage as unknown as StorageService,
    );
  });

  describe('getLiveModel', () => {
    it('returns null when the model does not exist', async () => {
      prisma.model.findUnique.mockResolvedValue(null);
      expect(await service.getLiveModel('nope')).toBeNull();
    });

    it('returns null when the model is inactive', async () => {
      prisma.model.findUnique.mockResolvedValue({
        isActive: false,
        supportsStreaming: true,
      });
      expect(await service.getLiveModel('m')).toBeNull();
    });

    it('returns null when the model does not support streaming', async () => {
      prisma.model.findUnique.mockResolvedValue({
        isActive: true,
        supportsStreaming: false,
      });
      expect(await service.getLiveModel('m')).toBeNull();
    });

    it('returns the model when active and streaming-capable', async () => {
      const model = { id: 'dpdfnet2', isActive: true, supportsStreaming: true };
      prisma.model.findUnique.mockResolvedValue(model);
      expect(await service.getLiveModel('dpdfnet2')).toBe(model);
    });
  });

  describe('finalizeSession', () => {
    async function makeState(): Promise<LiveSessionState> {
      const sessionId = randomUUID();
      const { tmpDir, originalStream, enhancedStream } =
        await service.openSessionFiles(sessionId);
      const state = new LiveSessionState(
        sessionId,
        'user-1',
        'dpdfnet2',
        tmpDir,
      );
      state.originalStream = originalStream;
      state.enhancedStream = enhancedStream;
      return state;
    }

    it('discards temp files and creates nothing when save is false', async () => {
      const state = await makeState();
      state.originalStream.write(Buffer.from([1, 0, 2, 0]));
      state.enhancedStream.write(Buffer.from([1, 0, 2, 0]));

      const audioId = await service.finalizeSession(state, false);

      expect(audioId).toBeUndefined();
      expect(storage.put).not.toHaveBeenCalled();
      expect(prisma.audioFile.create).not.toHaveBeenCalled();
      await expect(stat(state.tmpDir)).rejects.toThrow();
    });

    it('wraps PCM in WAV, stores both files, and creates an AudioFile row when save is true', async () => {
      const state = await makeState();
      const pcm = Buffer.from(new Int16Array([1, 2, 3, 4]).buffer);
      state.originalStream.write(pcm);
      state.enhancedStream.write(pcm);

      const audioId = await service.finalizeSession(state, true);

      expect(audioId).toEqual(expect.any(String));
      expect(storage.put).toHaveBeenCalledTimes(2);
      const [[originalKey, originalWav], [enhancedKey, enhancedWav]] = storage
        .put.mock.calls as [string, Buffer][];
      expect(originalKey).toBe(`users/user-1/audio/${audioId}/original.wav`);
      expect(enhancedKey).toBe(`users/user-1/audio/${audioId}/enhanced.wav`);
      expect(originalWav.subarray(44)).toEqual(pcm);
      expect(enhancedWav.subarray(44)).toEqual(pcm);

      expect(prisma.audioFile.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            id: audioId,
            userId: 'user-1',
            source: 'live',
          }),
        }),
      );
      await expect(stat(state.tmpDir)).rejects.toThrow();
    });
  });

  describe('endSession', () => {
    it('persists rounded averages, dropped frames, and audioId', async () => {
      await service.endSession('session-1', {
        avgLatencyMs: 4.6,
        avgRtf: 0.021,
        droppedFrames: 2,
        audioId: 'audio-1',
      });

      expect(prisma.liveSession.update).toHaveBeenCalledWith({
        where: { id: 'session-1' },
        data: expect.objectContaining({
          avgLatencyMs: 5,
          avgRtf: 0.021,
          droppedFrames: 2,
          audioId: 'audio-1',
        }),
      });
    });

    it('persists nulls when no stats were ever recorded', async () => {
      await service.endSession('session-1', {
        avgLatencyMs: null,
        avgRtf: null,
        droppedFrames: 0,
        audioId: undefined,
      });

      expect(prisma.liveSession.update).toHaveBeenCalledWith({
        where: { id: 'session-1' },
        data: expect.objectContaining({
          avgLatencyMs: null,
          avgRtf: null,
          droppedFrames: 0,
          audioId: undefined,
        }),
      });
    });
  });
});
