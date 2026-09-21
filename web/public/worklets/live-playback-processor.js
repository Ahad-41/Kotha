// Runs in the AudioWorkletGlobalScope — see live-capture-processor.js for
// why this can't import app modules. This is a small ring buffer (~1 s
// capacity at 16 kHz) that pads with silence on underrun instead of
// stalling, so playback never hard-stops waiting for the next network frame.
class LivePlaybackProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.capacity = 16000;
    this.buffer = new Float32Array(this.capacity);
    this.writeIndex = 0;
    this.readIndex = 0;
    this.available = 0;

    this.port.onmessage = (event) => {
      const view = new DataView(event.data);
      const count = event.data.byteLength / 2;
      for (let i = 0; i < count; i++) {
        const sample = view.getInt16(i * 2, true) / 32768;
        this.buffer[this.writeIndex] = sample;
        this.writeIndex = (this.writeIndex + 1) % this.capacity;
        if (this.available < this.capacity) {
          this.available++;
        } else {
          // Full (network is outrunning playback): drop the oldest sample
          // rather than let latency grow unbounded.
          this.readIndex = (this.readIndex + 1) % this.capacity;
        }
      }
    };
  }

  process(_inputs, outputs) {
    const channel = outputs[0][0];
    for (let i = 0; i < channel.length; i++) {
      if (this.available > 0) {
        channel[i] = this.buffer[this.readIndex];
        this.readIndex = (this.readIndex + 1) % this.capacity;
        this.available--;
      } else {
        channel[i] = 0;
      }
    }
    return true;
  }
}

registerProcessor("live-playback-processor", LivePlaybackProcessor);
