import { WriteStream } from 'fs';
import { MlStreamConnection } from './ml-stream.client';

/** In-memory bookkeeping for one active live session, keyed by socket id in
 * `LiveGateway`. Persisted state (avgLatencyMs/avgRtf/droppedFrames/audioId)
 * is written to `live_sessions` only once, in `LiveService.endSession`. */
export class LiveSessionState {
  mlConn!: MlStreamConnection;
  originalStream!: WriteStream;
  enhancedStream!: WriteStream;

  sentSamples = 0;
  recvSamples = 0;
  droppedFrames = 0;

  /** Consecutive `onStats` cycles seen as slow (rtf > 1 or bufferedAmount over
   * the backpressure threshold). Reset to 0 on a healthy cycle. */
  slowServerStrikes = 0;
  warnedSlowServer = false;
  lastDroppedWarningAt = 0;
  /** false once the FR-LIVE-6 fallback has fired for this session; further
   * `live.audio` frames are ignored until `live.stop`. */
  accepting = true;

  latencySamplesMs: number[] = [];
  rtfSamples: number[] = [];

  constructor(
    public readonly id: string,
    public readonly userId: string,
    public readonly modelId: string,
    public readonly tmpDir: string,
  ) {}

  recordStats(latencyMs: number, rtf: number): void {
    this.latencySamplesMs.push(latencyMs);
    this.rtfSamples.push(rtf);
    // Cap memory over long sessions; recent samples are what matter for the
    // final average anyway.
    const MAX_SAMPLES = 200;
    if (this.latencySamplesMs.length > MAX_SAMPLES) {
      this.latencySamplesMs.shift();
      this.rtfSamples.shift();
    }
  }

  averages(): { avgLatencyMs: number | null; avgRtf: number | null } {
    const avg = (values: number[]): number | null =>
      values.length === 0
        ? null
        : values.reduce((sum, v) => sum + v, 0) / values.length;
    return {
      avgLatencyMs: avg(this.latencySamplesMs),
      avgRtf: avg(this.rtfSamples),
    };
  }
}
