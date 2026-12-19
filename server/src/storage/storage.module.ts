import { Module } from '@nestjs/common';
import { readStoragePath } from '../common/config/env';
import { FileCleanupService } from './file-cleanup.service';
import { LocalDiskStorage } from './local-disk-storage';
import { STORAGE_PROVIDER } from './storage.types';
import { StoredContentRegistry } from './stored-content.registry';

@Module({
  providers: [
    {
      provide: STORAGE_PROVIDER,
      useFactory: (): LocalDiskStorage => {
        const problems: string[] = [];
        const path = readStoragePath(process.env, problems);
        if (path === null) {
          throw new Error(`Invalid environment: ${problems.join('; ')}`);
        }
        return new LocalDiskStorage(path);
      },
    },
    StoredContentRegistry,
    FileCleanupService,
  ],
  exports: [STORAGE_PROVIDER, FileCleanupService, StoredContentRegistry],
})
export class StorageModule {}
