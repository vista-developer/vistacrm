/**
 * Which records a thing hung on a record is shown on (plan 14, 5.2, and plan
 * 16, 5.3). Activities and files share this one rule. Pure: the caller passes
 * in what each record module says the reader may see, and gets back Prisma
 * filters that fit both the Activity and the Attachment table (they have the
 * same four link columns and relations). Nothing here reads the database.
 *
 * Safety rule: the company and contact branches of a timeline always carry
 * `leadId: null`. A conversion adds company and contact links to a lead's
 * activities and files; those links never grant visibility, so a reader who may
 * see the company but not the lead never gets the lead's things through them.
 * A related branch carries only that module's own scope, and is left out
 * without view on the module.
 */
import { PermissionModule, type Prisma } from '../../generated/prisma/client';
import type { ReassignEntity } from '../constants';

/**
 * What the reader may see of each record type: `{ companyId, ...ownerScope }`
 * from the module's own `viewWhere`, or null without view on that module.
 */
export type TimelineScopes = {
  leads: Prisma.LeadWhereInput | null;
  accounts: Prisma.AccountWhereInput | null;
  contacts: Prisma.ContactWhereInput | null;
  deals: Prisma.DealWhereInput | null;
};

/** The link columns of an activity or a file row. */
export type RecordLinks = {
  leadId: string | null;
  accountId: string | null;
  contactId: string | null;
  dealId: string | null;
};

export type RecordHome = { entity: ReassignEntity; id: string };

/**
 * A where-type that fits both `ActivityWhereInput` and `AttachmentWhereInput`:
 * only what this file builds.
 */
export type LinkedWhere = {
  leadId?: string | null;
  accountId?: string | null;
  contactId?: string | null;
  dealId?: string | null;
  lead?: { is: Prisma.LeadWhereInput };
  account?: { is: Prisma.AccountWhereInput };
  contact?: { is: Prisma.ContactWhereInput };
  deal?: { is: Prisma.DealWhereInput };
  OR?: LinkedWhere[];
};

/**
 * The record a row was added to: the lead if `leadId` is set (a conversion adds
 * company and contact links to it), otherwise the one other link. Null for a
 * row with no link, which the database refuses.
 */
export function homeOf(links: RecordLinks): RecordHome | null {
  if (links.leadId !== null) return { entity: 'LEADS', id: links.leadId };
  if (links.dealId !== null) return { entity: 'DEALS', id: links.dealId };
  if (links.contactId !== null) {
    return { entity: 'CONTACTS', id: links.contactId };
  }
  if (links.accountId !== null) {
    return { entity: 'ACCOUNTS', id: links.accountId };
  }
  return null;
}

/** Rows added to this very record. */
export function ownWhere(entity: ReassignEntity, id: string): LinkedWhere {
  switch (entity) {
    case 'LEADS':
      return { leadId: id };
    case 'DEALS':
      return { dealId: id };
    case 'CONTACTS':
      return { leadId: null, contactId: id };
    case 'ACCOUNTS':
      return { leadId: null, accountId: id };
    default: {
      const unreachable: never = entity;
      return unreachable;
    }
  }
}

/**
 * Everything a record gathers (plan 14, 5.2), as one OR so a row appears once.
 * A related branch exists only if its scope is not null, and carries that
 * module's own scope. The record itself is assumed visible: the caller has run
 * `assertCanView` on it.
 */
export function timelineWhere(
  entity: ReassignEntity,
  id: string,
  scopes: TimelineScopes,
): { OR: LinkedWhere[] } {
  const branches: LinkedWhere[] = [ownWhere(entity, id)];
  switch (entity) {
    case 'LEADS':
      break;
    case 'DEALS':
      if (scopes.leads) {
        branches.push({
          lead: { is: { AND: [scopes.leads, { convertedDealId: id }] } },
        });
      }
      break;
    case 'CONTACTS':
      if (scopes.deals) {
        branches.push({
          deal: { is: { AND: [scopes.deals, { primaryContactId: id }] } },
        });
      }
      if (scopes.leads) {
        branches.push({
          lead: { is: { AND: [scopes.leads, { convertedContactId: id }] } },
        });
      }
      break;
    case 'ACCOUNTS':
      if (scopes.contacts) {
        branches.push({
          leadId: null,
          contact: { is: { AND: [scopes.contacts, { accountId: id }] } },
        });
      }
      if (scopes.deals) {
        branches.push({
          deal: { is: { AND: [scopes.deals, { accountId: id }] } },
        });
      }
      if (scopes.leads) {
        branches.push({
          lead: { is: { AND: [scopes.leads, { convertedAccountId: id }] } },
        });
      }
      break;
    default: {
      const unreachable: never = entity;
      return unreachable;
    }
  }
  return { OR: branches };
}

/** The permission module behind a record type. */
export function moduleOf(entity: ReassignEntity): PermissionModule {
  switch (entity) {
    case 'LEADS':
      return PermissionModule.LEADS;
    case 'ACCOUNTS':
      return PermissionModule.ACCOUNTS;
    case 'CONTACTS':
      return PermissionModule.CONTACTS;
    case 'DEALS':
      return PermissionModule.DEALS;
    default: {
      const unreachable: never = entity;
      return unreachable;
    }
  }
}
