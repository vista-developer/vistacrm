import { Injectable } from '@nestjs/common';
import type { ImportEntity } from '../generated/prisma/client';
import type { ImportTarget } from './import-target';

/**
 * The import targets, added by the modules that own the records (plan 27,
 * 5.6), like reminder resolvers. Registering an entity again replaces it.
 */
@Injectable()
export class ImportRegistry {
  private readonly targets = new Map<ImportEntity, ImportTarget>();

  register(target: ImportTarget): void {
    this.targets.set(target.entity, target);
  }

  get(entity: ImportEntity): ImportTarget | undefined {
    return this.targets.get(entity);
  }
}
