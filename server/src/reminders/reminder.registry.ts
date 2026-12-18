import { Injectable } from '@nestjs/common';
import type { ReminderSubject } from '../generated/prisma/client';
import type { ReminderResolver } from './reminder.types';

/**
 * One resolver per subject (plan 17, 5.1). A subject's module registers its
 * resolver in `onModuleInit`; the engine never reads a subject's tables.
 */
@Injectable()
export class ReminderRegistry {
  private readonly resolvers = new Map<ReminderSubject, ReminderResolver>();

  /** A second registration of a subject is a programming error and stops the start. */
  register(resolver: ReminderResolver): void {
    if (this.resolvers.has(resolver.subject)) {
      throw new Error(
        `A reminder resolver is already registered for ${resolver.subject}`,
      );
    }
    this.resolvers.set(resolver.subject, resolver);
  }

  /** Null when no module registered the subject (its module is not loaded). */
  find(subject: ReminderSubject): ReminderResolver | null {
    return this.resolvers.get(subject) ?? null;
  }

  all(): ReminderResolver[] {
    return [...this.resolvers.values()];
  }
}
