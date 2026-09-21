import {
  NotFoundException,
  PayloadTooLargeException,
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { PrismaService } from '../common/prisma/prisma.service';
import * as ffmpegUtil from '../common/audio/ffmpeg.util';
import { STORAGE_SERVICE } from '../storage/storage.service';
import { JobsService } from '../jobs/jobs.service';
import { AiService } from '../ai/ai.service';
import { MlServiceClient } from '../ml-service/ml-service.client';
import { AudioService } from './audio.service';

jest.mock('../common/audio/ffmpeg.util');

function riffWav(): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.write('WAVE', 8, 'ascii');
  return header;
}

describe('AudioService', () => {
  let service: AudioService;
  let prisma: {
    model: { findUnique: jest.Mock };
    audioFile: {
      create: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
    };
    enhancementJob: { create: jest.Mock; findFirst: jest.Mock };
  };
  let storage: { put: jest.Mock; getStream: jest.Mock; delete: jest.Mock };
  let queue: { add: jest.Mock };
  let configValues: Record<string, unknown>;

  const uploadFile = (
    overrides: Partial<Express.Multer.File> = {},
  ): Express.Multer.File =>
    ({
      buffer: riffWav(),
      size: riffWav().length,
      originalname: 'test.wav',
      mimetype: 'audio/wav',
      ...overrides,
    }) as Express.Multer.File;

  beforeEach(async () => {
    jest.clearAllMocks();
    configValues = {
      MAX_UPLOAD_MB: 25,
      MAX_AUDIO_SECONDS: 120,
      DEFAULT_MODEL: 'dpdfnet2',
    };

    prisma = {
      model: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'dpdfnet2', isActive: true }),
      },
      audioFile: {
        create: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      enhancementJob: {
        create: jest.fn(),
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };
    storage = { put: jest.fn(), getStream: jest.fn(), delete: jest.fn() };
    queue = { add: jest.fn() };

    (ffmpegUtil.convertTo16kMonoWav as jest.Mock).mockResolvedValue(
      Buffer.from('16k-wav'),
    );
    (ffmpegUtil.getAudioDurationSeconds as jest.Mock).mockResolvedValue(10);

    const moduleRef = await Test.createTestingModule({
      providers: [
        AudioService,
        { provide: PrismaService, useValue: prisma },
        { provide: STORAGE_SERVICE, useValue: storage },
        { provide: getQueueToken('enhance'), useValue: queue },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn(
              (key: string, fallback?: unknown) =>
                configValues[key] ?? fallback,
            ),
          },
        },
        {
          provide: JobsService,
          useValue: { enqueueTranscription: jest.fn() },
        },
        {
          provide: AiService,
          useValue: { summarizeTranscript: jest.fn() },
        },
        {
          provide: MlServiceClient,
          useValue: { getQuality: jest.fn(), transcribe: jest.fn() },
        },
      ],
    }).compile();

    service = moduleRef.get(AudioService);
  });

  describe('create', () => {
    it('stores the file, creates a queued job, and enqueues it', async () => {
      prisma.audioFile.create.mockResolvedValue({
        id: 'audio-1',
        title: null,
        source: 'upload',
      });
      prisma.enhancementJob.create.mockResolvedValue({
        id: 'job-1',
        status: 'queued',
        modelId: 'dpdfnet2',
        strength: 100,
      });

      const result = await service.create('user-1', uploadFile(), {});

      expect(storage.put).toHaveBeenCalledTimes(2);
      expect(prisma.enhancementJob.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'queued',
            modelId: 'dpdfnet2',
            strength: 100,
          }),
        }),
      );
      expect(queue.add).toHaveBeenCalledWith(
        'enhance',
        { jobId: 'job-1' },
        expect.objectContaining({ attempts: 3 }),
      );
      expect(result.audio.id).toBe('audio-1');
      expect(result.job.status).toBe('queued');
    });

    it('rejects a file larger than MAX_UPLOAD_MB', async () => {
      configValues.MAX_UPLOAD_MB = 0; // anything is "too large"

      await expect(
        service.create('user-1', uploadFile(), {}),
      ).rejects.toBeInstanceOf(PayloadTooLargeException);
    });

    it('rejects a file that does not look like audio', async () => {
      const badFile = uploadFile({ buffer: Buffer.from('not audio at all') });

      await expect(
        service.create('user-1', badFile, {}),
      ).rejects.toBeInstanceOf(UnsupportedMediaTypeException);
    });

    it('rejects audio longer than MAX_AUDIO_SECONDS', async () => {
      (ffmpegUtil.getAudioDurationSeconds as jest.Mock).mockResolvedValue(9999);

      await expect(
        service.create('user-1', uploadFile(), {}),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
    });

    it('rejects an unknown modelId', async () => {
      prisma.model.findUnique.mockResolvedValue(null);

      await expect(
        service.create('user-1', uploadFile(), { modelId: 'not-a-model' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('reuses a cached result instead of enqueueing when sha256+model+strength already has a done job', async () => {
      prisma.audioFile.create.mockResolvedValue({
        id: 'audio-2',
        title: null,
        source: 'upload',
      });
      prisma.enhancementJob.findFirst.mockResolvedValue({
        id: 'job-old',
        processingMs: 500,
        rtf: 0.05,
        audio: { enhancedWavKey: 'k.wav', enhancedMp3Key: 'k.mp3' },
      });
      prisma.enhancementJob.create.mockResolvedValue({
        id: 'job-2',
        status: 'done',
        modelId: 'dpdfnet2',
        strength: 100,
      });

      const result = await service.create('user-1', uploadFile(), {});

      expect(queue.add).not.toHaveBeenCalled();
      expect(prisma.enhancementJob.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'done',
            cacheHitOf: 'job-old',
          }),
        }),
      );
      expect(prisma.audioFile.update).toHaveBeenCalledWith({
        where: { id: 'audio-2' },
        data: { enhancedWavKey: 'k.wav', enhancedMp3Key: 'k.mp3' },
      });
      expect(result.job.status).toBe('done');
    });
  });

  describe('findAll', () => {
    it('applies the status filter as "some job has this status"', async () => {
      prisma.audioFile.findMany.mockResolvedValue([]);
      prisma.audioFile.count.mockResolvedValue(0);

      await service.findAll('user-1', { status: 'failed' } as never);

      expect(prisma.audioFile.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            jobs: { some: { status: 'failed' } },
          }),
        }),
      );
    });
  });

  describe('findOne', () => {
    it("throws NotFoundException for another user's audio", async () => {
      prisma.audioFile.findFirst.mockResolvedValue(null);

      await expect(
        service.findOne('user-1', 'someone-elses-audio'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('remove', () => {
    it('soft-deletes the row and removes every stored file key', async () => {
      prisma.audioFile.findFirst.mockResolvedValue({
        id: 'audio-3',
        originalKey: 'o.wav',
        input16kKey: 'i.wav',
        enhancedWavKey: 'e.wav',
        enhancedMp3Key: null,
      });

      await service.remove('user-1', 'audio-3');

      expect(prisma.audioFile.update).toHaveBeenCalledWith({
        where: { id: 'audio-3' },
        data: { deletedAt: expect.any(Date) },
      });
      expect(storage.delete).toHaveBeenCalledTimes(3);
      expect(storage.delete).toHaveBeenCalledWith('o.wav');
      expect(storage.delete).toHaveBeenCalledWith('i.wav');
      expect(storage.delete).toHaveBeenCalledWith('e.wav');
    });
  });

  describe('getEnhancedStream', () => {
    it('throws NotFoundException when the enhanced file is not ready yet', async () => {
      prisma.audioFile.findFirst.mockResolvedValue({
        id: 'audio-4',
        enhancedWavKey: null,
        enhancedMp3Key: null,
      });

      await expect(
        service.getEnhancedStream('user-1', 'audio-4', 'wav'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('returns the stream and mime type for a ready wav file', async () => {
      prisma.audioFile.findFirst.mockResolvedValue({
        id: 'audio-5',
        enhancedWavKey: 'e.wav',
        enhancedMp3Key: 'e.mp3',
      });
      storage.getStream.mockReturnValue('fake-stream');

      const result = await service.getEnhancedStream(
        'user-1',
        'audio-5',
        'wav',
      );

      expect(storage.getStream).toHaveBeenCalledWith('e.wav');
      expect(result).toEqual({ stream: 'fake-stream', mime: 'audio/wav' });
    });
  });
});
