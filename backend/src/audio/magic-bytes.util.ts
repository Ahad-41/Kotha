// Sniffs the file header rather than trusting the client-supplied extension/MIME
// (docs/02-DESIGN.md §7: "Check the file header (magic bytes), not only the extension.")

const ACCEPTED_MIME_TYPES = [
  'audio/wav',
  'audio/x-wav',
  'audio/mpeg',
  'audio/mp4',
  'audio/m4a',
  'audio/aac',
  'audio/ogg',
  'audio/webm',
  'audio/flac',
  'video/webm', // some browsers report webm audio recordings with a video/* MIME
] as const;

export function detectAudioMime(buffer: Buffer): string | null {
  if (buffer.length < 4) {
    return null;
  }

  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WAVE'
  ) {
    return 'audio/wav';
  }

  if (buffer.subarray(0, 4).toString('ascii') === 'fLaC') {
    return 'audio/flac';
  }

  if (buffer.subarray(0, 4).toString('ascii') === 'OggS') {
    return 'audio/ogg';
  }

  if (buffer.subarray(0, 3).toString('ascii') === 'ID3') {
    return 'audio/mpeg';
  }
  if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) {
    return 'audio/mpeg'; // MP3 frame sync (no ID3 header)
  }

  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    return 'audio/mp4'; // m4a/aac in an MP4 container
  }

  if (buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) {
    return 'audio/webm'; // EBML header (WebM/Matroska)
  }

  return null;
}

export function isAcceptedAudioMime(mime: string): boolean {
  return (ACCEPTED_MIME_TYPES as readonly string[]).includes(mime);
}
