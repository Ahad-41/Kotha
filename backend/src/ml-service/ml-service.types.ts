export interface MlModelInfo {
  id: string;
  label: string;
  supportsStreaming: boolean;
  avgRtf: number | null;
  params: number | null;
  license: string | null;
  isDefault: boolean;
}

export interface MlEnhanceResult {
  buffer: Buffer;
  processingMs: number;
  audioSeconds: number;
  rtf: number;
}

export interface MlTranscribeSegment {
  start: number;
  end: number;
  text: string;
}

export interface MlTranscribeResult {
  language: string;
  text: string;
  segments: MlTranscribeSegment[];
}

export interface DnsMosScores {
  sig: number;
  bak: number;
  ovr: number;
}

export interface AudioQualityMetrics {
  dnsmos: DnsMosScores;
  snrDb: number;
}

export interface MlQualityResult {
  before: AudioQualityMetrics;
  after: AudioQualityMetrics | null;
  noiseType: string;
}

export class MlServiceError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
