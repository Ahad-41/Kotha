import {
  convertTo16kMonoWav,
  convertWavToMp3,
  getAudioDurationSeconds,
} from './ffmpeg.util';

function makeWav(durationSec: number, sampleRate = 44100): Buffer {
  const numSamples = Math.floor(durationSec * sampleRate);
  const dataSize = numSamples * 2; // 16-bit mono
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8, 'ascii');
  buffer.write('fmt ', 12, 'ascii');
  buffer.writeUInt32LE(16, 16); // fmt chunk size
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28); // byte rate
  buffer.writeUInt16LE(2, 32); // block align
  buffer.writeUInt16LE(16, 34); // bits per sample
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const sample = Math.round(Math.sin(i / 20) * 10000);
    buffer.writeInt16LE(sample, 44 + i * 2);
  }

  return buffer;
}

describe('ffmpeg.util', () => {
  it('converts a wav to 16 kHz mono', async () => {
    const input = makeWav(1, 44100);

    const output = await convertTo16kMonoWav(input);

    expect(output.subarray(0, 4).toString('ascii')).toBe('RIFF');
    // Sample rate is a little-endian uint32 at byte offset 24 of a canonical WAV header.
    expect(output.readUInt32LE(24)).toBe(16000);
    expect(output.readUInt16LE(22)).toBe(1); // channel count
  });

  it('reports the duration of a wav file', async () => {
    const input = makeWav(2, 16000);

    const duration = await getAudioDurationSeconds(input);

    expect(duration).toBeCloseTo(2, 1);
  });

  it('converts a wav to mp3', async () => {
    const wav = await convertTo16kMonoWav(makeWav(1, 44100));

    const mp3 = await convertWavToMp3(wav);

    expect(mp3.length).toBeGreaterThan(0);
    expect(mp3.subarray(0, 3).toString('ascii')).not.toBe('RIFF');
  });

  it('rejects when ffmpeg cannot parse the input', async () => {
    await expect(
      convertTo16kMonoWav(Buffer.from('not audio data')),
    ).rejects.toThrow();
  });
});
