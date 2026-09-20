import { Injectable, NotFoundException } from '@nestjs/common';
import { JobResponse, toJobResponse } from '../audio/audio.mapper';
import { PrismaService } from '../common/prisma/prisma.service';

@Injectable()
export class JobsService {
  constructor(private readonly prisma: PrismaService) {}

  async findOne(userId: string, id: string): Promise<JobResponse> {
    const job = await this.prisma.enhancementJob.findFirst({
      where: { id, userId },
    });
    if (!job) {
      throw new NotFoundException('Job not found');
    }
    return toJobResponse(job);
  }
}
