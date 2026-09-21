import { InjectQueue } from '@nestjs/bullmq';
import {
  Inject,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { Queue } from 'bullmq';
import { createHash, randomUUID } from 'crypto';
import { PrismaService } from '../common/prisma/prisma.service';
import {
  convertTo16kMonoWav,
  getAudioDurationSeconds,
} from '../common/audio/ffmpeg.util';
import { STORAGE_SERVICE, StorageService } from '../storage/storage.service';
import {
  AudioResponse,
  JobResponse,
  toAudioResponse,
  toJobResponse,
} from './audio.mapper';
import { ListAudioQueryDto } from './dto/list-audio-query.dto';
import { UpdateAudioDto } from './dto/update-audio.dto';
import { UploadAudioDto } from './dto/upload-audio.dto';
import { detectAudioMime, isAcceptedAudioMime } from './magic-bytes.util';

import { AiService } from '../ai/ai.service';
import { JobsService } from '../jobs/jobs.service';
import { MlServiceClient } from '../ml-service/ml-service.client';
import { TranscribeAudioDto } from './dto/transcribe-audio.dto';

const MIME_EXTENSIONS: Record<string, string> = {
  'audio/wav': 'wav',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/ogg': 'ogg',
  'audio/webm': 'webm',
  'audio/flac': 'flac',
};

@Injectable()
export class AudioService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
    @InjectQueue('enhance') private readonly enhanceQueue: Queue,
    private readonly jobsService: JobsService,
    private readonly aiService: AiService,
    private readonly mlServiceClient: MlServiceClient,
  ) {}

  async create(
    userId: string,
    file: Express.Multer.File,
    dto: UploadAudioDto,
  ): Promise<{ audio: AudioResponse; job: JobResponse }> {
    const maxBytes =
      this.configService.get<number>('MAX_UPLOAD_MB', 25) * 1024 * 1024;
    if (file.size > maxBytes) {
      throw new PayloadTooLargeException('File exceeds MAX_UPLOAD_MB');
    }

    const detectedMime = detectAudioMime(file.buffer);
    if (!detectedMime || !isAcceptedAudioMime(detectedMime)) {
      throw new UnsupportedMediaTypeException(
        'Unsupported or unrecognized audio format',
      );
    }

    const input16k = await convertTo16kMonoWav(file.buffer);
    const durationSec = await getAudioDurationSeconds(input16k);
    const maxSeconds = this.configService.get<number>('MAX_AUDIO_SECONDS', 120);
    if (durationSec > maxSeconds) {
      throw new UnprocessableEntityException(
        `Audio exceeds MAX_AUDIO_SECONDS (${maxSeconds}s)`,
      );
    }

    const modelId =
      dto.modelId ??
      this.configService.get<string>('DEFAULT_MODEL', 'dpdfnet2');
    const model = await this.prisma.model.findUnique({
      where: { id: modelId },
    });
    if (!model || !model.isActive) {
      throw new NotFoundException(`Unknown model: ${modelId}`);
    }
    const strength = dto.strength ?? 100;
    const sha256 = createHash('sha256').update(file.buffer).digest('hex');

    const audioId = randomUUID();
    const ext = MIME_EXTENSIONS[detectedMime] ?? 'bin';
    const originalKey = `users/${userId}/audio/${audioId}/original.${ext}`;
    const input16kKey = `users/${userId}/audio/${audioId}/input16k.wav`;
    await this.storage.put(originalKey, file.buffer);
    await this.storage.put(input16kKey, input16k);

    const audio = await this.prisma.audioFile.create({
      data: {
        id: audioId,
        userId,
        title: dto.title,
        source: 'upload',
        originalKey,
        originalMime: detectedMime,
        originalBytes: BigInt(file.size),
        input16kKey,
        durationSec,
        sha256,
      },
    });

    const job = await this.createJob(
      audio.id,
      userId,
      modelId,
      strength,
      sha256,
    );

    return { audio: toAudioResponse(audio, job), job: toJobResponse(job) };
  }

  private async createJob(
    audioId: string,
    userId: string,
    modelId: string,
    strength: number,
    sha256: string,
  ) {
    // Cache (FR-ENH-12): each audio row currently gets at most one job, so "the
    // latest job for this sha256+model+strength" and "any done job" are equivalent.
    const cached = await this.prisma.enhancementJob.findFirst({
      where: {
        modelId,
        strength,
        status: 'done',
        audio: { sha256, id: { not: audioId }, deletedAt: null },
      },
      include: { audio: true },
      orderBy: { finishedAt: 'desc' },
    });

    if (cached) {
      const job = await this.prisma.enhancementJob.create({
        data: {
          audioId,
          userId,
          modelId,
          strength,
          status: 'done',
          processingMs: cached.processingMs,
          rtf: cached.rtf,
          cacheHitOf: cached.id,
          startedAt: new Date(),
          finishedAt: new Date(),
        },
      });
      await this.prisma.audioFile.update({
        where: { id: audioId },
        data: {
          enhancedWavKey: cached.audio.enhancedWavKey,
          enhancedMp3Key: cached.audio.enhancedMp3Key,
        },
      });
      return job;
    }

    const job = await this.prisma.enhancementJob.create({
      data: { audioId, userId, modelId, strength, status: 'queued' },
    });
    await this.enhanceQueue.add(
      'enhance',
      { jobId: job.id },
      { attempts: 3, backoff: { type: 'exponential', delay: 2000 } },
    );
    return job;
  }

  async findAll(
    userId: string,
    query: ListAudioQueryDto,
  ): Promise<{
    items: AudioResponse[];
    page: number;
    limit: number;
    total: number;
  }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: Prisma.AudioFileWhereInput = { userId, deletedAt: null };
    if (query.q) {
      where.title = { contains: query.q, mode: 'insensitive' };
    }
    if (query.status) {
      where.jobs = { some: { status: query.status } };
    }
    if (query.from || query.to) {
      where.createdAt = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: new Date(query.to) } : {}),
      };
    }

    const [items, total] = await Promise.all([
      this.prisma.audioFile.findMany({
        where,
        include: { jobs: { orderBy: { queuedAt: 'desc' }, take: 1 } },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.audioFile.count({ where }),
    ]);

    return {
      items: items.map((audio) => toAudioResponse(audio, audio.jobs[0])),
      page,
      limit,
      total,
    };
  }

  async findOne(userId: string, id: string): Promise<AudioResponse> {
    const audio = await this.prisma.audioFile.findFirst({
      where: { id, userId, deletedAt: null },
      include: { jobs: { orderBy: { queuedAt: 'desc' }, take: 1 } },
    });
    if (!audio) {
      throw new NotFoundException('Audio not found');
    }
    return toAudioResponse(audio, audio.jobs[0]);
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateAudioDto,
  ): Promise<AudioResponse> {
    await this.ensureOwned(userId, id);
    const audio = await this.prisma.audioFile.update({
      where: { id },
      data: { title: dto.title },
      include: { jobs: { orderBy: { queuedAt: 'desc' }, take: 1 } },
    });
    return toAudioResponse(audio, audio.jobs[0]);
  }

  async remove(userId: string, id: string): Promise<void> {
    const audio = await this.ensureOwned(userId, id);
    await this.prisma.audioFile.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await Promise.all(
      [
        audio.originalKey,
        audio.input16kKey,
        audio.enhancedWavKey,
        audio.enhancedMp3Key,
      ]
        .filter((key): key is string => Boolean(key))
        .map((key) => this.storage.delete(key)),
    );
  }

  async getOriginalStream(userId: string, id: string) {
    const audio = await this.ensureOwned(userId, id);
    return {
      stream: this.storage.getStream(audio.originalKey),
      mime: audio.originalMime,
    };
  }

  async getEnhancedStream(userId: string, id: string, format: 'wav' | 'mp3') {
    const audio = await this.ensureOwned(userId, id);
    const key = format === 'mp3' ? audio.enhancedMp3Key : audio.enhancedWavKey;
    if (!key) {
      throw new NotFoundException('Enhanced audio is not ready yet');
    }
    return {
      stream: this.storage.getStream(key),
      mime: format === 'mp3' ? 'audio/mpeg' : 'audio/wav',
    };
  }

  private async ensureOwned(userId: string, id: string) {
    const audio = await this.prisma.audioFile.findFirst({
      where: { id, userId, deletedAt: null },
    });
    if (!audio) {
      throw new NotFoundException('Audio not found');
    }
    return audio;
  }

  async transcribe(
    userId: string,
    id: string,
    dto: TranscribeAudioDto,
  ): Promise<{ jobId: string; message: string }> {
    await this.ensureOwned(userId, id);
    const jobId = await this.jobsService.enqueueTranscription({
      audioId: id,
      userId,
      language: dto.language,
      useEnhanced: dto.useEnhanced ?? true,
    });
    return { jobId, message: 'Transcription queued' };
  }

  async getTranscript(userId: string, id: string) {
    await this.ensureOwned(userId, id);
    const transcript = await this.prisma.transcript.findUnique({
      where: { audioId: id },
    });
    if (!transcript) {
      throw new NotFoundException('Transcript not found');
    }
    return {
      language: transcript.language,
      text: transcript.text,
      segments: transcript.segments,
      summary: transcript.summary,
      translation: transcript.translation,
      usedEnhanced: transcript.usedEnhanced,
      createdAt: transcript.createdAt,
    };
  }

  async summarize(userId: string, id: string): Promise<{ summary: string }> {
    await this.ensureOwned(userId, id);
    const transcript = await this.prisma.transcript.findUnique({
      where: { audioId: id },
    });
    if (!transcript || !transcript.text) {
      throw new NotFoundException(
        'No transcript available to summarize. Please transcribe the audio first.',
      );
    }
    const summary = await this.aiService.summarizeTranscript(
      transcript.text,
      userId,
      transcript.language,
    );
    await this.prisma.transcript.update({
      where: { audioId: id },
      data: { summary },
    });
    return { summary };
  }

  async getQuality(userId: string, id: string) {
    const audio = await this.ensureOwned(userId, id);
    const existing = await this.prisma.qualityReport.findUnique({
      where: { audioId: id },
    });
    if (existing) {
      return {
        before: existing.beforeJson,
        after: existing.afterJson,
        noiseType: existing.noiseType,
      };
    }

    const beforeWav = await this.storage.getBuffer(
      audio.input16kKey || audio.originalKey,
    );
    let afterWav: Buffer | undefined;
    if (audio.enhancedWavKey) {
      try {
        afterWav = await this.storage.getBuffer(audio.enhancedWavKey);
      } catch {
        afterWav = undefined;
      }
    }

    const result = await this.mlServiceClient.getQuality({
      beforeWav,
      afterWav,
    });

    await this.prisma.qualityReport.upsert({
      where: { audioId: id },
      create: {
        audioId: id,
        beforeJson: result.before as unknown as Prisma.InputJsonValue,
        afterJson: (result.after ?? {}) as unknown as Prisma.InputJsonValue,
        noiseType: result.noiseType,
      },
      update: {
        beforeJson: result.before as unknown as Prisma.InputJsonValue,
        afterJson: (result.after ?? {}) as unknown as Prisma.InputJsonValue,
        noiseType: result.noiseType,
      },
    });

    return result;
  }
}
