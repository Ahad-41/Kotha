import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject } from '@nestjs/common';
import { Job } from 'bullmq';
import { convertWavToMp3 } from '../common/audio/ffmpeg.util';
import { PrismaService } from '../common/prisma/prisma.service';
import { MlServiceClient } from '../ml-service/ml-service.client';
import { MlServiceError } from '../ml-service/ml-service.types';
import { STORAGE_SERVICE, StorageService } from '../storage/storage.service';
import { JobsGateway } from './jobs.gateway';

export interface EnhanceJobData {
  jobId: string;
}

@Processor('enhance')
export class EnhanceProcessor extends WorkerHost {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
    private readonly mlServiceClient: MlServiceClient,
    private readonly jobsGateway: JobsGateway,
  ) {
    super();
  }

  async process(job: Job<EnhanceJobData>): Promise<void> {
    const dbJob = await this.prisma.enhancementJob.findUnique({
      where: { id: job.data.jobId },
      include: { audio: true },
    });
    if (!dbJob) {
      return; // the audio/job row was deleted before the worker picked this up
    }

    await this.prisma.enhancementJob.update({
      where: { id: dbJob.id },
      data: {
        status: 'processing',
        startedAt: new Date(),
        attempts: { increment: 1 },
      },
    });
    this.jobsGateway.emitJobUpdated(dbJob.userId, {
      jobId: dbJob.id,
      audioId: dbJob.audioId,
      status: 'processing',
      error: null,
    });

    try {
      const wavBuffer = await this.storage.getBuffer(
        dbJob.audio.input16kKey as string,
      );
      const result = await this.mlServiceClient.enhance({
        wav: wavBuffer,
        model: dbJob.modelId,
        strength: dbJob.strength / 100,
      });
      const mp3Buffer = await convertWavToMp3(result.buffer);

      const wavKey = `users/${dbJob.userId}/audio/${dbJob.audioId}/enhanced.wav`;
      const mp3Key = `users/${dbJob.userId}/audio/${dbJob.audioId}/enhanced.mp3`;
      await this.storage.put(wavKey, result.buffer);
      await this.storage.put(mp3Key, mp3Buffer);

      await this.prisma.audioFile.update({
        where: { id: dbJob.audioId },
        data: { enhancedWavKey: wavKey, enhancedMp3Key: mp3Key },
      });
      await this.prisma.enhancementJob.update({
        where: { id: dbJob.id },
        data: {
          status: 'done',
          processingMs: Math.round(result.processingMs),
          rtf: result.rtf,
          finishedAt: new Date(),
        },
      });
      this.jobsGateway.emitJobUpdated(dbJob.userId, {
        jobId: dbJob.id,
        audioId: dbJob.audioId,
        status: 'done',
        error: null,
      });
    } catch (error) {
      const isLastAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      if (isLastAttempt) {
        const message =
          error instanceof Error ? error.message : 'Unknown error';
        await this.prisma.enhancementJob.update({
          where: { id: dbJob.id },
          data: {
            status: 'failed',
            errorCode:
              error instanceof MlServiceError ? error.code : 'INTERNAL',
            errorMessage: message,
            finishedAt: new Date(),
          },
        });
        this.jobsGateway.emitJobUpdated(dbJob.userId, {
          jobId: dbJob.id,
          audioId: dbJob.audioId,
          status: 'failed',
          error: message,
        });
      }
      throw error;
    }
  }
}
