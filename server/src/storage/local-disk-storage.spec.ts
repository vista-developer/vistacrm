import { resolve } from 'node:path';
import { LocalDiskStorage } from './local-disk-storage';
import { StorageKeyError } from './storage.types';

describe('private storage keys', () => {
  it('resolves only paths inside the configured root', () => {
    const root = resolve('private-storage-for-unit-test');
    const storage = new LocalDiskStorage(root);
    expect(storage.resolveKey('attachments/tenant/leads/id/file.pdf')).toBe(
      resolve(root, 'attachments/tenant/leads/id/file.pdf'),
    );
    for (const key of [
      '.',
      '',
      '../escape.pdf',
      'attachments/../../escape',
      resolve('outside.pdf'),
      'bad\0name',
    ]) {
      expect(() => storage.resolveKey(key)).toThrow(StorageKeyError);
    }
  });
});
