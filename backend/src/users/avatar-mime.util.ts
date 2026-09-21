// Sniffs the file header rather than trusting the client-supplied extension/MIME,
// same rule as audio uploads (docs/02-DESIGN.md §7), applied to avatar images.

const MIME_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

export function detectImageMime(buffer: Buffer): string | null {
  if (buffer.length < 12) {
    return null;
  }

  if (
    buffer
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

export function isAcceptedImageMime(mime: string): boolean {
  return mime in MIME_EXTENSIONS;
}

export function extensionForImageMime(mime: string): string {
  return MIME_EXTENSIONS[mime] ?? 'bin';
}
