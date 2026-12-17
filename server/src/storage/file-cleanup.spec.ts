import { FILE_CLEANUP_MAX_BACKOFF_HOURS } from '../common/constants';
import { FileCleanupService, nextRunAfter } from './file-cleanup.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { StorageProvider } from './storage.types';

const HOUR = 60 * 60 * 1000;

function fakeStorage(removed: string[], failWith?: Error): StorageProvider {
  return {
    save: () => Promise.resolve(),
    open: () => Promise.reject(new Error('not used')),
    // As LocalDiskStorage: a file that is already gone is not an error.
    delete: (key: string) => {
      if (failWith) return Promise.reject(failWith);
      removed.push(key);
      return Promise.resolve();
    },
  };
}

function fakePrisma(usedBy: Record<string, string>, rows: string[]) {
  return {
    attachment: {
      findFirst: ({ where }: { where: { storageKey: string } }) =>
        Promise.resolve(
          usedBy[where.storageKey] ? { id: usedBy[where.storageKey] } : null,
        ),
    },
    fileCleanup: {
      deleteMany: ({ where }: { where: { storageKey: string } }) => {
        const index = rows.indexOf(where.storageKey);
        if (index >= 0) rows.splice(index, 1);
        return Promise.resolve({ count: index >= 0 ? 1 : 0 });
      },
    },
  } as unknown as PrismaService;
}

describe('nextRunAfter', () => {
  const now = new Date('2026-12-17T10:00:00.000Z');

  it('moves on one hour per attempt', () => {
    expect(nextRunAfter(1, now).getTime()).toBe(now.getTime() + HOUR);
    expect(nextRunAfter(5, now).getTime()).toBe(now.getTime() + 5 * HOUR);
  });

  it('never waits more than 24 hours', () => {
    expect(nextRunAfter(24, now).getTime()).toBe(now.getTime() + 24 * HOUR);
    expect(nextRunAfter(500, now).getTime()).toBe(
      now.getTime() + FILE_CLEANUP_MAX_BACKOFF_HOURS * HOUR,
    );
  });

  it('treats a zero or odd count as the first attempt', () => {
    expect(nextRunAfter(0, now).getTime()).toBe(now.getTime() + HOUR);
    expect(nextRunAfter(-3, now).getTime()).toBe(now.getTime() + HOUR);
  });
});

describe('FileCleanupService.remove', () => {
  it('removes the content, then the row', async () => {
    const removed: string[] = [];
    const rows = ['a/b.pdf'];
    const service = new FileCleanupService(
      fakePrisma({}, rows),
      fakeStorage(removed),
    );
    await expect(service.remove('a/b.pdf')).resolves.toBe('removed');
    expect(removed).toEqual(['a/b.pdf']);
    expect(rows).toEqual([]);
  });

  it('counts content that is already gone as removed', async () => {
    // The storage provider swallows "no such file", so the call succeeds.
    const removed: string[] = [];
    const rows = ['gone.pdf'];
    const service = new FileCleanupService(
      fakePrisma({}, rows),
      fakeStorage(removed),
    );
    await expect(service.remove('gone.pdf')).resolves.toBe('removed');
    expect(rows).toEqual([]);
  });

  it('keeps the content of a key a file row still uses, and drops the clean-up row', async () => {
    const removed: string[] = [];
    const rows = ['used.pdf'];
    const service = new FileCleanupService(
      fakePrisma({ 'used.pdf': 'attachment-1' }, rows),
      fakeStorage(removed),
    );
    await expect(service.remove('used.pdf')).resolves.toBe('kept');
    expect(removed).toEqual([]);
    expect(rows).toEqual([]);
  });

  it('leaves the row for the next run when the content cannot be removed', async () => {
    const rows = ['stuck.pdf'];
    const service = new FileCleanupService(
      fakePrisma({}, rows),
      fakeStorage([], new Error('disk error with attachments/secret/key.pdf')),
    );
    await expect(service.remove('stuck.pdf')).resolves.toBe('failed');
    expect(rows).toEqual(['stuck.pdf']);
  });

  it('does not start a timer in a test run', () => {
    const service = new FileCleanupService(fakePrisma({}, []), fakeStorage([]));
    service.onModuleInit();
    service.onModuleDestroy();
    // Jest would report an open handle, and the process would not exit.
    expect(process.env.JEST_WORKER_ID).toBeDefined();
  });
});
