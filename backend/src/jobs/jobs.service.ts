import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, NotFoundException } from '@nestjs/common';
import { Queue } from 'bullmq';
import { JobResponse, toJobResponse } from '../audio/audio.mapper';
import { PrismaService } from '../common/prisma/prisma.service';
import { TranscribeJobData } from './transcribe.processor';

@Injectable()
export class JobsService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue('transcribe')
    private readonly transcribeQueue: Queue<TranscribeJobData>,
  ) {}

  async findOne(userId: string, id: string): Promise<JobResponse> {
    const job = await this.prisma.enhancementJob.findFirst({
      where: { id, userId },
    });
    if (!job) {
      throw new NotFoundException('Job not found');
    }
    return toJobResponse(job);
  }

  async enqueueTranscription(data: TranscribeJobData): Promise<string> {
    const job = await this.transcribeQueue.add('transcribe', data, {
      attempts: 2,
      removeOnComplete: true,
    });
    return job.id as string;
  }
}
