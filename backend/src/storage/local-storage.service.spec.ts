import { ConfigService } from '@nestjs/config';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { LocalStorageService } from './local-storage.service';

describe('LocalStorageService', () => {
  let service: LocalStorageService;
  let rootDir: string;

  beforeEach(() => {
    rootDir = mkdtempSync(join(tmpdir(), 'kotha-storage-test-'));
    const configService = {
      get: (key: string, fallback?: string) =>
        key === 'STORAGE_ENCRYPTION_KEY'
          ? 'test-encryption-key'
          : (rootDir ?? fallback),
    } as unknown as ConfigService;
    service = new LocalStorageService(configService);
  });

  afterEach(() => {
    rmSync(rootDir, { recursive: true, force: true });
  });

  it('writes and reads back a buffer, creating nested directories', async () => {
    const key = 'users/u1/audio/a1/original.wav';

    await service.put(key, Buffer.from('hello'));

    expect(await service.exists(key)).toBe(true);
    expect((await service.getBuffer(key)).toString()).toBe('hello');
  });

  it('streams the same content that was written', async () => {
    const key = 'a/b.wav';
    await service.put(key, Buffer.from('stream-me'));

    const chunks: Buffer[] = [];
    for await (const chunk of service.getStream(key)) {
      chunks.push(chunk as Buffer);
    }

    expect(Buffer.concat(chunks).toString()).toBe('stream-me');
  });

  it('reports false for a key that was never written', async () => {
    expect(await service.exists('never/written.wav')).toBe(false);
  });

  it('delete removes the file', async () => {
    const key = 'to-delete.wav';
    await service.put(key, Buffer.from('x'));

    await service.delete(key);

    expect(await service.exists(key)).toBe(false);
  });

  it('rejects a key that tries to escape the storage root', async () => {
    await expect(
      service.put('../escape.wav', Buffer.from('x')),
    ).rejects.toThrow('Invalid storage key');
  });

  it('encrypts content at rest (on-disk bytes do not contain the plaintext)', async () => {
    const key = 'secret.wav';
    const plaintext = 'this-should-not-appear-on-disk-in-the-clear';
    await service.put(key, Buffer.from(plaintext));

    const rawBytes = readFileSync(join(rootDir, key));
    expect(rawBytes.toString('latin1')).not.toContain(plaintext);
    expect(rawBytes.length).toBeGreaterThan(Buffer.from(plaintext).length);
    expect((await service.getBuffer(key)).toString()).toBe(plaintext);
  });
});
