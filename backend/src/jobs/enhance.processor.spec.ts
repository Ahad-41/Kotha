import { Job } from 'bullmq';
import { convertWavToMp3 } from '../common/audio/ffmpeg.util';
import { PrismaService } from '../common/prisma/prisma.service';
import { MlServiceClient } from '../ml-service/ml-service.client';
import { MlServiceError } from '../ml-service/ml-service.types';
import { EnhanceProcessor } from './enhance.processor';
import { JobsGateway } from './jobs.gateway';

jest.mock('../common/audio/ffmpeg.util');

describe('EnhanceProcessor', () => {
  let processor: EnhanceProcessor;
  let prisma: {
    enhancementJob: { findUnique: jest.Mock; update: jest.Mock };
    audioFile: { update: jest.Mock };
  };
  let storage: { getBuffer: jest.Mock; put: jest.Mock };
  let mlServiceClient: { enhance: jest.Mock };
  let jobsGateway: { emitJobUpdated: jest.Mock };

  const dbJob = {
    id: 'job-1',
    audioId: 'audio-1',
    userId: 'user-1',
    modelId: 'dpdfnet2',
    strength: 80,
    audio: { input16kKey: 'users/user-1/audio/audio-1/input16k.wav' },
  };

  const makeBullJob = (overrides: Partial<Job> = {}): Job =>
    ({
      data: { jobId: 'job-1' },
      attemptsMade: 0,
      opts: { attempts: 3 },
      ...overrides,
    }) as unknown as Job;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma = {
      enhancementJob: {
        findUnique: jest.fn().mockResolvedValue(dbJob),
        update: jest.fn(),
      },
      audioFile: { update: jest.fn() },
    };
    storage = {
      getBuffer: jest.fn().mockResolvedValue(Buffer.from('16k-wav')),
      put: jest.fn(),
    };
    mlServiceClient = { enhance: jest.fn() };
    jobsGateway = { emitJobUpdated: jest.fn() };
    (convertWavToMp3 as jest.Mock).mockResolvedValue(Buffer.from('mp3-bytes'));

    processor = new EnhanceProcessor(
      prisma as unknown as PrismaService,
      storage as never,
      mlServiceClient as unknown as MlServiceClient,
      jobsGateway as unknown as JobsGateway,
    );
  });

  it('does nothing when the job row no longer exists', async () => {
    prisma.enhancementJob.findUnique.mockResolvedValue(null);

    await processor.process(makeBullJob());

    expect(mlServiceClient.enhance).not.toHaveBeenCalled();
  });

  it('converts strength from 0-100 to 0-1 before calling ml-service', async () => {
    mlServiceClient.enhance.mockResolvedValue({
      buffer: Buffer.from('enhanced'),
      processingMs: 900,
      audioSeconds: 10,
      rtf: 0.09,
    });

    await processor.process(makeBullJob());

    expect(mlServiceClient.enhance).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'dpdfnet2', strength: 0.8 }),
    );
  });

  it('on success: stores wav+mp3, marks the job done, and emits done', async () => {
    mlServiceClient.enhance.mockResolvedValue({
      buffer: Buffer.from('enhanced'),
      processingMs: 900,
      audioSeconds: 10,
      rtf: 0.09,
    });

    await processor.process(makeBullJob());

    expect(storage.put).toHaveBeenCalledTimes(2);
    expect(prisma.audioFile.update).toHaveBeenCalledWith({
      where: { id: 'audio-1' },
      data: {
        enhancedWavKey: 'users/user-1/audio/audio-1/enhanced.wav',
        enhancedMp3Key: 'users/user-1/audio/audio-1/enhanced.mp3',
      },
    });
    expect(prisma.enhancementJob.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'done',
          processingMs: 900,
          rtf: 0.09,
        }),
      }),
    );
    expect(jobsGateway.emitJobUpdated).toHaveBeenLastCalledWith('user-1', {
      jobId: 'job-1',
      audioId: 'audio-1',
      status: 'done',
      error: null,
    });
  });

  it('on the final attempt failure: marks the job failed with the ml-service error code and rethrows', async () => {
    mlServiceClient.enhance.mockRejectedValue(
      new MlServiceError(404, 'MODEL_NOT_FOUND', 'Unknown model'),
    );

    await expect(
      processor.process(
        makeBullJob({ attemptsMade: 2, opts: { attempts: 3 } }),
      ),
    ).rejects.toThrow('Unknown model');

    expect(prisma.enhancementJob.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'failed',
          errorCode: 'MODEL_NOT_FOUND',
          errorMessage: 'Unknown model',
        }),
      }),
    );
    expect(jobsGateway.emitJobUpdated).toHaveBeenLastCalledWith('user-1', {
      jobId: 'job-1',
      audioId: 'audio-1',
      status: 'failed',
      error: 'Unknown model',
    });
  });

  it('on a non-final attempt failure: rethrows without marking the job failed', async () => {
    mlServiceClient.enhance.mockRejectedValue(
      new Error('transient network error'),
    );

    await expect(
      processor.process(
        makeBullJob({ attemptsMade: 0, opts: { attempts: 3 } }),
      ),
    ).rejects.toThrow('transient network error');

    expect(prisma.enhancementJob.update).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'failed' }),
      }),
    );
  });
});
