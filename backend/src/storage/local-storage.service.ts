import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'crypto';
import { existsSync } from 'fs';
import { mkdir, readFile, rm, writeFile } from 'fs/promises';
import { dirname, resolve, sep } from 'path';
import { PassThrough, Readable } from 'stream';
import { StorageService } from './storage.service';

const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;

/** Files are stored as `iv (12B) | authTag (16B) | ciphertext`, encrypted with
 * AES-256-GCM using a server-held key (NFR-14, ADR-023). This protects data on
 * disk/backups, not against the server operator — it is not end-to-end. */
@Injectable()
export class LocalStorageService implements StorageService {
  private readonly rootDir: string;
  private readonly key: Buffer;

  constructor(configService: ConfigService) {
    this.rootDir = resolve(
      configService.get<string>('STORAGE_DIR', './storage'),
    );
    const rawKey = configService.get<string>('STORAGE_ENCRYPTION_KEY', '');
    // Any-length passphrase -> a fixed 32-byte AES-256 key, so the env var
    // doesn't need to be exact base64/hex.
    this.key = createHash('sha256').update(rawKey).digest();
  }

  private resolvePath(key: string): string {
    const resolved = resolve(this.rootDir, key);
    if (resolved !== this.rootDir && !resolved.startsWith(this.rootDir + sep)) {
      throw new Error(`Invalid storage key: ${key}`);
    }
    return resolved;
  }

  private encrypt(data: Buffer): Buffer {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const ciphertext = Buffer.concat([cipher.update(data), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
  }

  private decrypt(blob: Buffer): Buffer {
    const iv = blob.subarray(0, IV_BYTES);
    const authTag = blob.subarray(IV_BYTES, IV_BYTES + AUTH_TAG_BYTES);
    const ciphertext = blob.subarray(IV_BYTES + AUTH_TAG_BYTES);
    const decipher = createDecipheriv('aes-256-gcm', this.key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  }

  async put(key: string, data: Buffer): Promise<void> {
    const filePath = this.resolvePath(key);
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, this.encrypt(data));
  }

  async getBuffer(key: string): Promise<Buffer> {
    const blob = await readFile(this.resolvePath(key));
    return this.decrypt(blob);
  }

  getStream(key: string): Readable {
    // Files here are audio clips bounded by MAX_UPLOAD_MB, so buffering the
    // whole (small) file to decrypt it is simpler than a streaming GCM
    // decipher; wrap it in a PassThrough so the sync `Readable` interface is
    // unchanged for callers.
    const pass = new PassThrough();
    this.getBuffer(key)
      .then((buf) => pass.end(buf))
      .catch((err: Error) => pass.destroy(err));
    return pass;
  }

  async delete(key: string): Promise<void> {
    await rm(this.resolvePath(key), { force: true });
  }

  async exists(key: string): Promise<boolean> {
    return existsSync(this.resolvePath(key));
  }
}
