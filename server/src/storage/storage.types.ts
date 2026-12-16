import type { Readable } from 'node:stream';

/** Injection token of the file store; LocalDiskStorage today, S3 later. */
export const STORAGE_PROVIDER = Symbol('STORAGE_PROVIDER');

export type OpenedFile = { stream: Readable; size: number };

export interface StorageProvider {
  /** Writes the file so a half-written one never has its real name. */
  save(key: string, data: Buffer, contentType: string): Promise<void>;
  /** Opens the file before any header is sent; throws StorageFileMissingError when gone. */
  open(key: string): Promise<OpenedFile>;
  /** Removes the file; a file that is already gone is not an error. */
  delete(key: string): Promise<void>;
}

/** The row exists but the file does not. */
export class StorageFileMissingError extends Error {
  constructor() {
    super('Stored file is missing');
    this.name = 'StorageFileMissingError';
  }
}

/** A key that would leave the storage root, or is not a usable key at all. */
export class StorageKeyError extends Error {
  constructor() {
    super('Storage key is not allowed');
    this.name = 'StorageKeyError';
  }
}
