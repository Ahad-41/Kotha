import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { PrismaService } from '../common/prisma/prisma.service';
import { MlServiceClient } from '../ml-service/ml-service.client';
import { STORAGE_SERVICE, StorageService } from '../storage/storage.service';
import { JobsGateway } from './jobs.gateway';

export interface TranscribeJobData {
  audioId: string;
  userId: string;
  language?: string;
  useEnhanced?: boolean;
}

@Processor('transcribe')
export class TranscribeProcessor extends WorkerHost {
  private readonly logger = new Logger(TranscribeProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
    private readonly mlServiceClient: MlServiceClient,
    private readonly jobsGateway: JobsGateway,
  ) {
    super();
  }

  async process(job: Job<TranscribeJobData>): Promise<void> {
    const { audioId, userId, language, useEnhanced } = job.data;

    const audio = await this.prisma.audioFile.findUnique({
      where: { id: audioId },
    });
    if (!audio) {
      this.logger.warn(`Audio ${audioId} not found for transcription`);
      return;
    }

    const key =
      useEnhanced && audio.enhancedWavKey
        ? audio.enhancedWavKey
        : audio.input16kKey || audio.originalKey;

    try {
      const buffer = await this.storage.getBuffer(key);
      const result = await this.mlServiceClient.transcribe({
        wav: buffer,
        language,
      });

      await this.prisma.transcript.upsert({
        where: { audioId },
        create: {
          audioId,
          language: result.language,
          text: result.text,
          segments: result.segments,
          usedEnhanced: Boolean(useEnhanced),
        },
        update: {
          language: result.language,
          text: result.text,
          segments: result.segments,
          usedEnhanced: Boolean(useEnhanced),
        },
      });

      this.jobsGateway.emitJobUpdated(userId, {
        jobId: job.id as string,
        audioId,
        status: 'done',
        error: null,
      });

      this.logger.log(
        `Transcribed audio ${audioId} (${result.language}, ${result.segments.length} segments)`,
      );
    } catch (error) {
      this.logger.error(
        `Transcription failed for audio ${audioId}: ${(error as Error).message}`,
      );
      this.jobsGateway.emitJobUpdated(userId, {
        jobId: job.id as string,
        audioId,
        status: 'failed',
        error: (error as Error).message,
      });
      throw error;
    }
  }
}
