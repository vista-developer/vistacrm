import type {
  AccountDuplicates,
  DuplicateReason,
} from '../accounts/accounts.types';
import { LEAD_DUPLICATES_MAX } from '../common/constants';
import type {
  ContactDuplicateReason,
  ContactDuplicates,
} from '../contacts/contacts.types';
import type {
  LeadDuplicateMatch,
  LeadDuplicateReason,
  LeadDuplicates,
} from './leads.types';

/** A cross-module lookup runs only if the caller has permission and usable inputs. */
export function allowedDuplicateCheck<T>(
  allowed: boolean,
  check: () => Promise<T>,
): Promise<T | null> {
  return allowed ? check() : Promise.resolve(null);
}

/** Result of the leads' own check: in scope, with the out-of-scope total. */
export type LeadCheckPart = {
  matches: LeadDuplicateMatch[];
  hiddenCount: number;
};

export function contactReason(
  reason: ContactDuplicateReason,
): LeadDuplicateReason | null {
  switch (reason) {
    case 'EMAIL':
      return 'EMAIL';
    case 'PHONE':
      return 'PHONE';
    case 'NAME':
      return null;
    default: {
      const unreachable: never = reason;
      return unreachable;
    }
  }
}

export function accountReason(
  reason: DuplicateReason,
): LeadDuplicateReason | null {
  switch (reason) {
    case 'NAME':
      return 'COMPANY_NAME';
    case 'DOMAIN':
      return 'DOMAIN';
    case 'TRN':
      return null;
    default: {
      const unreachable: never = reason;
      return unreachable;
    }
  }
}

function mapReasons<T>(
  reasons: readonly T[],
  map: (reason: T) => LeadDuplicateReason | null,
): LeadDuplicateReason[] {
  const out: LeadDuplicateReason[] = [];
  for (const reason of reasons) {
    const mapped = map(reason);
    if (mapped !== null) out.push(mapped);
  }
  return out;
}

/**
 * One answer from the checks that ran. A check that did not run is `null` and
 * adds nothing, not even to the hidden total. Order is leads, contacts,
 * companies; each part is cut to the per-check maximum.
 */
export function mergeDuplicates(parts: {
  leads: LeadCheckPart | null;
  contacts: ContactDuplicates | null;
  accounts: AccountDuplicates | null;
}): LeadDuplicates {
  const matches: LeadDuplicateMatch[] = [];
  let hiddenCount = 0;

  if (parts.leads) {
    matches.push(...parts.leads.matches.slice(0, LEAD_DUPLICATES_MAX));
    hiddenCount += parts.leads.hiddenCount;
  }
  if (parts.contacts) {
    for (const match of parts.contacts.matches.slice(0, LEAD_DUPLICATES_MAX)) {
      matches.push({
        entity: 'CONTACT',
        id: match.id,
        name: match.name,
        detail: match.account?.name ?? null,
        leadStatus: null,
        archived: match.archived,
        owner: match.owner,
        reasons: mapReasons(match.reasons, contactReason),
      });
    }
    hiddenCount += parts.contacts.hiddenCount;
  }
  if (parts.accounts) {
    for (const match of parts.accounts.matches.slice(0, LEAD_DUPLICATES_MAX)) {
      matches.push({
        entity: 'ACCOUNT',
        id: match.id,
        name: match.name,
        detail: match.domain,
        leadStatus: null,
        archived: match.archived,
        owner: match.owner,
        reasons: mapReasons(match.reasons, accountReason),
      });
    }
    hiddenCount += parts.accounts.hiddenCount;
  }
  return { matches, hiddenCount };
}
