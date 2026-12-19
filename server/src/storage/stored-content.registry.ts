import { Injectable } from '@nestjs/common';

/**
 * A module that keeps a storage key in its own rows (attachments, quotation
 * PDFs, the company logo) registers one check, so the clean-up job never
 * removes content a row still uses and storage never reads those tables
 * (plan 19, 5.1).
 */
export type StoredContentCheck = {
  key: string;
  isUsed(storageKey: string): Promise<boolean>;
};

export type ContentUse = { used: boolean; failed: string[] };

@Injectable()
export class StoredContentRegistry {
  private readonly checks = new Map<string, StoredContentCheck>();

  /** Registering a key again replaces the check (module reload). */
  register(check: StoredContentCheck): void {
    this.checks.set(check.key, check);
  }

  /**
   * Whether any registered owner uses the key. A check that throws is
   * reported in `failed`, and the caller must then keep the content: a doubt
   * never deletes a file.
   */
  async use(storageKey: string): Promise<ContentUse> {
    const failed: string[] = [];
    for (const check of this.checks.values()) {
      try {
        if (await check.isUsed(storageKey)) return { used: true, failed };
      } catch {
        failed.push(check.key);
      }
    }
    return { used: false, failed };
  }
}
