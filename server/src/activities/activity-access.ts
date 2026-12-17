/**
 * Who may see and change which activity (plan 14, 5.1 to 5.3). Pure: the
 * service passes in what each record module says the reader may see, and gets
 * back Prisma filters. Nothing here reads the database.
 *
 * Safety rule: the company and contact branches of a timeline always carry
 * `leadId: null`. A conversion adds company and contact links to a lead's
 * activities; those links never grant visibility, so a reader who may see the
 * company but not the lead never gets the lead's notes through them.
 */
import { hasPermission } from '../common/authorization/has-permission';
import type { ReassignEntity } from '../common/constants';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule, type Prisma } from '../generated/prisma/client';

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

/** The links of an activity row. */
export type ActivityLinks = {
  leadId: string | null;
  accountId: string | null;
  contactId: string | null;
  dealId: string | null;
};

export type ActivityHome = { entity: ReassignEntity; id: string };

/**
 * The record an activity was logged on: the lead if `leadId` is set (a
 * conversion adds company and contact links to it), otherwise the one other
 * link. Null for a row with no link, which the database refuses.
 */
export function homeOf(links: ActivityLinks): ActivityHome | null {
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

/** Activities logged on this very record. */
export function ownWhere(
  entity: ReassignEntity,
  id: string,
): Prisma.ActivityWhereInput {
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
 * Everything a record's timeline gathers (5.2), as one OR so an activity
 * appears once. A related branch exists only if its scope is not null, and
 * carries that module's own scope. The record itself is assumed visible: the
 * caller has run `assertCanView` on it.
 */
export function timelineWhere(
  entity: ReassignEntity,
  id: string,
  scopes: TimelineScopes,
): Prisma.ActivityWhereInput {
  const branches: Prisma.ActivityWhereInput[] = [ownWhere(entity, id)];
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

/**
 * Activities whose home the reader may see. Used to open an entry for edit or
 * delete, and by nothing that lists across records. With no scope at all the
 * empty OR matches nothing.
 */
export function visibleWhere(
  scopes: TimelineScopes,
): Prisma.ActivityWhereInput {
  const branches: Prisma.ActivityWhereInput[] = [];
  if (scopes.leads) branches.push({ lead: { is: scopes.leads } });
  if (scopes.deals) branches.push({ deal: { is: scopes.deals } });
  if (scopes.contacts) {
    branches.push({ leadId: null, contact: { is: scopes.contacts } });
  }
  if (scopes.accounts) {
    branches.push({ leadId: null, account: { is: scopes.accounts } });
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

type ActionUser = Pick<AuthUser, 'id' | 'companyRole' | 'permissions'>;

/**
 * What the reader may do with an entry (5.5). Nothing when the home is
 * archived or a converted lead (`homeReadOnly`); otherwise it needs
 * ACTIVITIES.edit and edit on the home's module. Edit: the author only.
 * Delete: the author, or someone with Delete on the home's module.
 */
export function activityActions(
  user: ActionUser,
  home: ReassignEntity,
  authorId: string,
  homeReadOnly: boolean,
): { edit: boolean; delete: boolean } {
  const module = moduleOf(home);
  const canChange =
    !homeReadOnly &&
    hasPermission(user, PermissionModule.ACTIVITIES, 'edit') &&
    hasPermission(user, module, 'edit');
  const own = authorId === user.id;
  return {
    edit: canChange && own,
    delete: canChange && (own || hasPermission(user, module, 'delete')),
  };
}

/** Whether the person may delete an entry whose home they can already change. */
export function mayDelete(
  user: ActionUser,
  home: ReassignEntity,
  authorId: string,
): boolean {
  return authorId === user.id || hasPermission(user, moduleOf(home), 'delete');
}
