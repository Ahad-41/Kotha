import { Readable } from 'stream';

export const STORAGE_SERVICE = Symbol('STORAGE_SERVICE');

export interface StorageService {
  put(key: string, data: Buffer): Promise<void>;
  getBuffer(key: string): Promise<Buffer>;
  getStream(key: string): Readable;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}
