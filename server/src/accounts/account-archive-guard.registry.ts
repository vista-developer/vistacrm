import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';

/**
 * Something that stops a company from being archived (plan 21, 5.9). Billing
 * registers one: a company with a client setup or an active engagement is a
 * client and cannot be archived until the setup is cancelled.
 */
export type AccountArchiveGuard = {
  key: string;
  /** The message to refuse with, or null when the company may be archived. */
  blocks(
    tx: Pick<Prisma.TransactionClient, 'engagement'>,
    input: { companyId: string; accountId: string },
  ): Promise<string | null>;
};

@Injectable()
export class AccountArchiveGuardRegistry {
  private readonly guards = new Map<string, AccountArchiveGuard>();

  /** Registering a key again replaces the guard (module reload). */
  register(guard: AccountArchiveGuard): void {
    this.guards.set(guard.key, guard);
  }

  /** Inside the archiving transaction, after the account row is locked. */
  async assertCanArchive(
    tx: Pick<Prisma.TransactionClient, 'engagement'>,
    input: { companyId: string; accountId: string },
  ): Promise<void> {
    for (const guard of this.guards.values()) {
      const message = await guard.blocks(tx, input);
      if (message !== null) throw new ConflictException(message);
    }
  }
}
