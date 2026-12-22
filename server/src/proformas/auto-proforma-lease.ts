import { ConflictException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';

/**
 * The job lost its lease: staff took the row over, or it expired and another
 * worker has it. The worker stops and removes its files. Not a failure. An
 * `HttpException`, so the send path hands it through unchanged.
 */
export class LostLeaseError extends ConflictException {
  constructor() {
    super('The automatic job no longer holds this proforma');
  }
}

/**
 * Takes the job row (last in the lock order, plan 20, 5.13) and checks it is
 * still pending with this lease. Throws `LostLeaseError` otherwise.
 */
export async function assertLease(
  tx: Prisma.TransactionClient,
  quotationId: string,
  leaseId: string,
): Promise<void> {
  const rows = await tx.$queryRaw<{ quotationId: string }[]>`
    SELECT "quotationId"::text AS "quotationId" FROM "AutoProforma"
    WHERE "quotationId" = ${quotationId}::uuid
      AND "leaseId" = ${leaseId}::uuid
      AND "status" = 'PENDING' AND "leasedUntil" > now()
    FOR UPDATE`;
  if (rows.length !== 1) throw new LostLeaseError();
}
