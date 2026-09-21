import { getQueueToken } from '@nestjs/bullmq';
import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../common/prisma/prisma.service';
import { JobsService } from './jobs.service';

describe('JobsService', () => {
  let service: JobsService;
  let prisma: { enhancementJob: { findFirst: jest.Mock } };
  let transcribeQueue: { add: jest.Mock };

  beforeEach(async () => {
    prisma = { enhancementJob: { findFirst: jest.fn() } };
    transcribeQueue = { add: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        JobsService,
        { provide: PrismaService, useValue: prisma },
        { provide: getQueueToken('transcribe'), useValue: transcribeQueue },
      ],
    }).compile();

    service = moduleRef.get(JobsService);
  });

  it('returns the mapped job when owned by the user', async () => {
    prisma.enhancementJob.findFirst.mockResolvedValue({
      id: 'job-1',
      status: 'done',
      modelId: 'dpdfnet2',
      strength: 100,
      processingMs: 900,
      rtf: 0.09,
      errorCode: null,
      errorMessage: null,
    });

    const result = await service.findOne('user-1', 'job-1');

    expect(result).toMatchObject({ id: 'job-1', status: 'done', rtf: 0.09 });
    expect(prisma.enhancementJob.findFirst).toHaveBeenCalledWith({
      where: { id: 'job-1', userId: 'user-1' },
    });
  });

  it('throws NotFoundException for a job owned by another user or missing', async () => {
    prisma.enhancementJob.findFirst.mockResolvedValue(null);

    await expect(service.findOne('user-1', 'not-mine')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
