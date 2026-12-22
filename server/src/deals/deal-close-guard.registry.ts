import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';

export type DealCloseAction = 'LOST' | 'ARCHIVE' | 'MOVE_COMPANY';

/**
 * Something that stops a deal from being marked lost or archived (plan 21,
 * 5.9). Billing registers one: a deal with a client setup cannot be closed
 * or moved to another company until the setup is cancelled. Same pattern as `CatalogUsageRegistry`.
 */
export type DealCloseGuard = {
  key: string;
  /** The message to refuse with, or null when the deal may be closed. */
  blocks(
    tx: Pick<Prisma.TransactionClient, 'engagement'>,
    input: { companyId: string; dealId: string; action: DealCloseAction },
  ): Promise<string | null>;
};

@Injectable()
export class DealCloseGuardRegistry {
  private readonly guards = new Map<string, DealCloseGuard>();

  /** Registering a key again replaces the guard (module reload). */
  register(guard: DealCloseGuard): void {
    this.guards.set(guard.key, guard);
  }

  /**
   * Inside the deal's transaction, after the deal lock. 409 with the first
   * guard's message; no guards means the deal may be closed.
   */
  async assertCanClose(
    tx: Pick<Prisma.TransactionClient, 'engagement'>,
    input: { companyId: string; dealId: string; action: DealCloseAction },
  ): Promise<void> {
    for (const guard of this.guards.values()) {
      const message = await guard.blocks(tx, input);
      if (message !== null) throw new ConflictException(message);
    }
  }
}
