/**
 * Which companies are clients and what status they show (plan 21, 5.8). Pure.
 * `Account.status` is not written by the setup: a prospect with a setup shows
 * as "setting up" until feature 22 activates it.
 */
import type { AccountStatus } from '../generated/prisma/client';

export const CLIENT_STATUSES = [
  'SETTING_UP',
  'ACTIVE',
  'PAUSED',
  'CHURNED',
] as const;
export type ClientStatus = (typeof CLIENT_STATUSES)[number];

/** The status of a client, or null when the company is not one. */
export function clientStatus(
  status: AccountStatus,
  engagementCount: number,
): ClientStatus | null {
  switch (status) {
    case 'ACTIVE':
    case 'PAUSED':
    case 'CHURNED':
      return status;
    case 'PROSPECT':
      return engagementCount > 0 ? 'SETTING_UP' : null;
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}
