import type { Prisma } from '../../generated/prisma/client';
import type { AuthUser } from './auth-user';

/**
 * What a record module offers to the modules that hang things on its records
 * (activities, files, later tasks). They never read the record's table: they
 * ask through this. Leads, companies, contacts and deals implement it; each
 * also offers `viewWhere(user)`, the where-fragment of what the reader may see
 * (null without view), which activities combine in relation filters.
 */
export interface RecordAccess {
  /** 403 without view; 404 when missing or out of scope. */
  assertCanView(user: AuthUser, id: string): Promise<{ readOnly: boolean }>;
  /**
   * Needs edit. Locks the row FOR NO KEY UPDATE in the caller's transaction;
   * 404 out of scope, 409 archived or converted.
   */
  lockForChange(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
  ): Promise<void>;
}
