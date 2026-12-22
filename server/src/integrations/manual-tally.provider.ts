import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { FileCleanupService } from '../storage/file-cleanup.service';
import {
  STORAGE_PROVIDER,
  type StorageProvider,
} from '../storage/storage.types';
import type { AccountingProvider } from './accounting-provider';

/**
 * Tax invoices uploaded by hand from Tally. Writes through the storage port
 * with the `FileCleanup` pattern (architecture extensibility rule 4): the
 * clean-up row exists before the content is saved, and the transaction that
 * saves the record settles it.
 */
@Injectable()
export class ManualTallyProvider implements AccountingProvider {
  readonly source = 'MANUAL_TALLY' as const;

  constructor(
    private readonly cleanup: FileCleanupService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  async store(input: {
    companyId: string;
    billingCycleId: string;
    file: Buffer;
  }): Promise<{ storageKey: string }> {
    const storageKey = `tax-invoices/${input.companyId}/${input.billingCycleId}/${randomUUID()}.pdf`;
    await this.cleanup.expect(storageKey);
    await this.storage.save(storageKey, input.file, 'application/pdf');
    return { storageKey };
  }
}
