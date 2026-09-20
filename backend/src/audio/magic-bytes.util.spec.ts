import { detectAudioMime, isAcceptedAudioMime } from './magic-bytes.util';

function riffWav(): Buffer {
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'ascii');
  header.write('WAVE', 8, 'ascii');
  return header;
}

describe('detectAudioMime', () => {
  it('detects a RIFF/WAVE header', () => {
    expect(detectAudioMime(riffWav())).toBe('audio/wav');
  });

  it('detects an OggS header', () => {
    expect(detectAudioMime(Buffer.from('OggS' + 'x'.repeat(10)))).toBe(
      'audio/ogg',
    );
  });

  it('detects an ID3-tagged mp3', () => {
    expect(detectAudioMime(Buffer.from('ID3' + '\x03\x00'))).toBe('audio/mpeg');
  });

  it('detects a headerless mp3 frame sync', () => {
    expect(detectAudioMime(Buffer.from([0xff, 0xfb, 0x90, 0x00]))).toBe(
      'audio/mpeg',
    );
  });

  it('detects an mp4/m4a ftyp box', () => {
    const buf = Buffer.alloc(12);
    buf.write('ftyp', 4, 'ascii');
    expect(detectAudioMime(buf)).toBe('audio/mp4');
  });

  it('returns null for an unrecognized or text file', () => {
    expect(detectAudioMime(Buffer.from('not audio data at all'))).toBeNull();
  });

  it('returns null for a buffer shorter than any signature', () => {
    expect(detectAudioMime(Buffer.from([0x00, 0x01]))).toBeNull();
  });
});

describe('isAcceptedAudioMime', () => {
  it('accepts wav and rejects an arbitrary mime', () => {
    expect(isAcceptedAudioMime('audio/wav')).toBe(true);
    expect(isAcceptedAudioMime('application/pdf')).toBe(false);
  });
});
