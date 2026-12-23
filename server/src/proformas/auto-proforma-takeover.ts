import { ConflictException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';

export const MSG_JOB_CREATING =
  'The proforma for this quotation is being made right now. Wait a minute and reload';
export const MSG_JOB_SENDING =
  'This proforma is being sent. Try again in a minute';

/**
 * What a staff write does to the automatic job (plan 20, 5.8, "When staff
 * step in"). Runs inside the staff transaction, under the deal and proforma
 * locks, and takes the `AutoProforma` row last (5.13).
 *
 * - `CREATE`: staff make the first payment themselves.
 * - `WRITE`: send, mark as sent, cancel, paid by hand, delete.
 * - `EDIT`: an edit; it ends a waiting job but not a call for attention.
 *
 * An active lease is a 409. A job that waits without a lease ends as `DONE`
 * with the reason `STAFF`, so it never sends something a person works on.
 * Never throws for a row that is not there.
 */
export type TakeoverKind = 'CREATE' | 'WRITE' | 'EDIT';

export async function takeOverJob(
  tx: Prisma.TransactionClient,
  companyId: string,
  by: { quotationId: string } | { proformaId: string },
  kind: TakeoverKind,
  now: Date = new Date(),
): Promise<void> {
  const found =
    'quotationId' in by
      ? await tx.$queryRaw<{ quotationId: string }[]>`
          SELECT "quotationId"::text AS "quotationId" FROM "AutoProforma"
          WHERE "quotationId" = ${by.quotationId}::uuid
            AND "companyId" = ${companyId}::uuid FOR UPDATE`
      : await tx.$queryRaw<{ quotationId: string }[]>`
          SELECT "quotationId"::text AS "quotationId" FROM "AutoProforma"
          WHERE "proformaId" = ${by.proformaId}::uuid
            AND "companyId" = ${companyId}::uuid FOR UPDATE`;
  const quotationId = found[0]?.quotationId;
  if (quotationId === undefined) {
    // The later-period job is keyed by the period (plan 23, 5.8): same rules.
    if ('proformaId' in by)
      await takeOverPeriodJob(tx, companyId, by.proformaId, kind, now);
    return;
  }
  const row = await tx.autoProforma.findUnique({
    where: { quotationId },
    select: { status: true, leasedUntil: true },
  });
  if (row === null) return;
  if (
    row.status === 'PENDING' &&
    row.leasedUntil !== null &&
    row.leasedUntil.getTime() > now.getTime()
  ) {
    throw new ConflictException(
      kind === 'CREATE' ? MSG_JOB_CREATING : MSG_JOB_SENDING,
    );
  }
  const ends =
    row.status === 'PENDING' ||
    (row.status === 'NEEDS_ATTENTION' && kind !== 'EDIT');
  if (!ends) return;
  await tx.autoProforma.update({
    where: { quotationId },
    data: {
      status: 'DONE',
      reason: 'STAFF',
      leaseId: null,
      leasedUntil: null,
    },
    select: { quotationId: true },
  });
}

/** The same take-over for the job of a later period, found by its proforma. */
async function takeOverPeriodJob(
  tx: Prisma.TransactionClient,
  companyId: string,
  proformaId: string,
  kind: TakeoverKind,
  now: Date,
): Promise<void> {
  const found = await tx.$queryRaw<{ billingCycleId: string }[]>`
    SELECT "billingCycleId"::text AS "billingCycleId" FROM "AutoPeriodProforma"
    WHERE "proformaId" = ${proformaId}::uuid
      AND "companyId" = ${companyId}::uuid FOR UPDATE`;
  const billingCycleId = found[0]?.billingCycleId;
  if (billingCycleId === undefined) return;
  const row = await tx.autoPeriodProforma.findUnique({
    where: { billingCycleId },
    select: { status: true, leasedUntil: true },
  });
  if (row === null) return;
  if (
    row.status === 'PENDING' &&
    row.leasedUntil !== null &&
    row.leasedUntil.getTime() > now.getTime()
  ) {
    throw new ConflictException(MSG_JOB_SENDING);
  }
  const ends =
    row.status === 'PENDING' ||
    (row.status === 'NEEDS_ATTENTION' && kind !== 'EDIT');
  if (!ends) return;
  await tx.autoPeriodProforma.update({
    where: { billingCycleId },
    data: {
      status: 'DONE',
      reason: 'STAFF',
      leaseId: null,
      leasedUntil: null,
    },
    select: { billingCycleId: true },
  });
}
