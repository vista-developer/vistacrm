import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module';
import { ACCOUNTING_PROVIDER } from './accounting-provider';
import { ManualTallyProvider } from './manual-tally.provider';

/** Outside systems behind ports. Today: Tally by hand. */
@Module({
  imports: [StorageModule],
  providers: [
    ManualTallyProvider,
    { provide: ACCOUNTING_PROVIDER, useExisting: ManualTallyProvider },
  ],
  exports: [ACCOUNTING_PROVIDER],
})
export class IntegrationsModule {}
