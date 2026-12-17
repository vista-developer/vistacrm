import type { Prisma } from '../../generated/prisma/client';
import type { AuthUser } from './auth-user';

/**
 * What a record module offers to the modules that hang things on its records
 * (activities, files, follow-ups). They never read the record's table: they
 * ask through this. Leads, companies, contacts and deals implement it; each
 * also offers `viewWhere(user)`, the where-fragment of what the reader may see
 * (null without view), which activities combine in relation filters.
 */
export interface RecordAccess {
  /** 403 without view; 404 when missing or out of scope. */
  assertCanView(
    user: AuthUser,
    id: string,
  ): Promise<{ readOnly: boolean; ownerId: string }>;
  /**
   * Needs edit. Locks the row FOR NO KEY UPDATE in the caller's transaction;
   * 404 out of scope, 409 archived or converted.
   */
  lockForChange(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
  ): Promise<void>;
  /**
   * Locks the row FOR NO KEY UPDATE by tenant, with no permission or scope
   * check, because someone may finish work on a record they cannot edit. Null
   * when the row is missing. Only FollowUpsService calls it, after its own
   * checks; `readOnly` is an archived record or a converted lead.
   */
  lockForFollowUp(
    tx: Prisma.TransactionClient,
    companyId: string,
    id: string,
  ): Promise<{ ownerId: string; readOnly: boolean } | null>;
}
