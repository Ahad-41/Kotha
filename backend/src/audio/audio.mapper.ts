import {
  AudioFile,
  AudioSource,
  EnhancementJob,
  JobStatus,
} from '@prisma/client';

export interface JobResponse {
  id: string;
  status: JobStatus;
  modelId: string;
  strength: number;
  processingMs: number | null;
  rtf: number | null;
  error: string | null;
}

export interface AudioResponse {
  id: string;
  title: string | null;
  durationSec: number | null;
  originalMime: string;
  createdAt: Date;
  source: AudioSource;
  latestJob: JobResponse | null;
}

export function toJobResponse(job: EnhancementJob): JobResponse {
  return {
    id: job.id,
    status: job.status,
    modelId: job.modelId,
    strength: job.strength,
    processingMs: job.processingMs,
    rtf: job.rtf !== null ? Number(job.rtf) : null,
    error:
      job.status === 'failed'
        ? (job.errorMessage ?? job.errorCode ?? 'Unknown error')
        : null,
  };
}

export function toAudioResponse(
  audio: AudioFile,
  latestJob?: EnhancementJob | null,
): AudioResponse {
  return {
    id: audio.id,
    title: audio.title,
    durationSec: audio.durationSec !== null ? Number(audio.durationSec) : null,
    originalMime: audio.originalMime,
    createdAt: audio.createdAt,
    source: audio.source,
    latestJob: latestJob ? toJobResponse(latestJob) : null,
  };
}
