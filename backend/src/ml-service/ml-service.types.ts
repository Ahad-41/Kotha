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

export class MlServiceError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
