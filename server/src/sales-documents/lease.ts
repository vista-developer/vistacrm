import { QUOTATION_SEND_LEASE_MS } from '../common/constants';

/** A lease set less than `QUOTATION_SEND_LEASE_MS` ago is still held. Shared by quotations and proformas. */
export function leaseActive(sendStartedAt: Date | null, now: Date): boolean {
  return (
    sendStartedAt !== null &&
    now.getTime() - sendStartedAt.getTime() < QUOTATION_SEND_LEASE_MS
  );
}
