import type { FileCleanupService } from './file-cleanup.service';

/**
 * After a failed upload (plan 16, 5.4 step 5; plan 19, 5.12). Claiming the
 * clean-up row means the saving transaction can no longer settle it, so the
 * content may go. Row not found: the transaction did commit and only the
 * answer was lost, or the job already finished; `findSaved` tells which and
 * returns what was saved, or null. Never throws: the caller is already
 * handling the original error.
 */
export async function settleFailedUpload<T>(
  cleanup: Pick<FileCleanupService, 'claim' | 'remove'>,
  storageKey: string,
  findSaved: () => Promise<T | null>,
  onError: (error: unknown) => void,
): Promise<T | null> {
  try {
    if (await cleanup.claim(storageKey)) {
      await cleanup.remove(storageKey);
      return null;
    }
    return await findSaved();
  } catch (error) {
    onError(error);
    return null;
  }
}
