// Runs in the AudioWorkletGlobalScope (loaded via audioWorklet.addModule),
// so it can't import app modules. The AudioContext that registers this
// processor is created with sampleRate: 16000 (see use-live-audio.ts), so
// the browser resamples the mic input for us before it ever reaches here —
// no manual resampling needed.
class LiveCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frameSize = 320; // 20 ms @ 16 kHz
    this.buffer = new Float32Array(this.frameSize);
    this.filled = 0;
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel) {
      for (let i = 0; i < channel.length; i++) {
        this.buffer[this.filled++] = channel[i];
        if (this.filled === this.frameSize) {
          const pcm16 = new Int16Array(this.frameSize);
          for (let j = 0; j < this.frameSize; j++) {
            const clamped = Math.max(-1, Math.min(1, this.buffer[j]));
            pcm16[j] = Math.round(clamped * 32767);
          }
          this.port.postMessage(pcm16.buffer, [pcm16.buffer]);
          this.filled = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor("live-capture-processor", LiveCaptureProcessor);
