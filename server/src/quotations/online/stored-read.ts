import type { StorageProvider } from '../../storage/storage.types';

/** The whole stored file. Throws what the storage throws; callers log and answer generically. */
export async function readStoredFile(
  storage: StorageProvider,
  key: string,
): Promise<Buffer> {
  const opened = await storage.open(key);
  const chunks: Buffer[] = [];
  for await (const chunk of opened.stream as AsyncIterable<Buffer | string>) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}
