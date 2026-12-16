import { Module } from '@nestjs/common';
import { readStoragePath } from '../common/config/env';
import { LocalDiskStorage } from './local-disk-storage';
import { STORAGE_PROVIDER } from './storage.types';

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
  ],
  exports: [STORAGE_PROVIDER],
})
export class StorageModule {}
