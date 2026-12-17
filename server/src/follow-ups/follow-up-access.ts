/**
 * Who may see and do what with a follow-up (plan 15, 5.2 and 5.3). Pure: the
 * service passes in what each record module says the reader may see, and gets
 * back Prisma filters and flags. Nothing here reads the database.
 *
 * A follow-up belongs to a person; the card on a record shows everything on
 * that record to everyone who may view it. A record the reader may not open
 * never reveals its name, type or id.
 */
import { moduleOf } from '../common/authorization/record-links';
import { hasPermission } from '../common/authorization/has-permission';
import { isInScope, ownerScope } from '../common/authorization/owner-scope';
import {
  CONTACT_SEARCH_MAX_WORDS,
  type ReassignEntity,
} from '../common/constants';
import type { AuthUser } from '../common/types/auth-user';
import {
  PermissionModule,
  type ActivityType,
  type FollowUpOutcome,
  type FollowUpStatus,
  type FollowUpType,
  type Prisma,
} from '../generated/prisma/client';

const TASKS = PermissionModule.TASKS;

type AccessUser = Pick<
  AuthUser,
  'id' | 'companyId' | 'companyRole' | 'permissions' | 'teamScopeUserIds'
>;

/** `GET /follow-ups`: the person's TASKS scope. Own means assigned to me. */
export function listScope(user: AccessUser): Prisma.FollowUpWhereInput {
  return {
    companyId: user.companyId,
    ...ownerScope(user, TASKS, 'assigneeId'),
  };
}

/** Whether the reader may open a record of this type: view on its module and its owner in scope. */
export function recordVisible(
  user: AccessUser,
  entity: ReassignEntity,
  ownerId: string,
): boolean {
  const module = moduleOf(entity);
  return (
    hasPermission(user, module, 'view') && isInScope(user, module, ownerId)
  );
}

/** One by id: either the person is in the reader's TASKS scope, or the record is visible. */
export function canSeeFollowUp(
  user: AccessUser,
  input: { assigneeId: string; recordVisible: boolean },
): boolean {
  return (
    hasPermission(user, TASKS, 'view') &&
    (isInScope(user, TASKS, input.assigneeId) || input.recordVisible)
  );
}

export type ActionInput = {
  status: FollowUpStatus;
  type: FollowUpType;
  assigneeId: string;
  /** A step of the plan. */
  automatic: boolean;
  record: {
    entity: ReassignEntity;
    ownerId: string;
    /** Archived, or a converted lead. */
    readOnly: boolean;
    visible: boolean;
  };
};

export type FollowUpActions = {
  edit: boolean;
  assign: boolean;
  reopen: boolean;
  delete: boolean;
  log: boolean;
  outcome: boolean;
  planNext: boolean;
};

/**
 * What the reader may do with one follow-up. Edit (also finish and cancel)
 * needs TASKS.edit and the person in the reader's TASKS scope, not the right to
 * edit the record, so work given to someone can be finished. Nothing changes
 * on an archived record. Waiting steps and automatic steps are never reopened,
 * deleted or given away.
 */
export function followUpActions(
  user: AccessUser,
  input: ActionInput,
): FollowUpActions {
  const inScope = isInScope(user, TASKS, input.assigneeId);
  const changeable = !input.record.readOnly;
  const open = input.status === 'OPEN';
  const closed = input.status === 'DONE' || input.status === 'CANCELLED';
  const mine = inScope && changeable;
  const edit = open && mine && hasPermission(user, TASKS, 'edit');
  const editsRecord =
    input.record.visible &&
    changeable &&
    hasPermission(user, moduleOf(input.record.entity), 'edit');
  return {
    edit,
    assign: edit && !input.automatic && hasPermission(user, TASKS, 'assign'),
    reopen:
      closed && mine && !input.automatic && hasPermission(user, TASKS, 'edit'),
    delete:
      input.status !== 'WAITING' &&
      mine &&
      !input.automatic &&
      hasPermission(user, TASKS, 'delete'),
    log: edit && editsRecord && hasPermission(user, 'ACTIVITIES', 'create'),
    outcome:
      edit &&
      editsRecord &&
      input.record.entity === 'LEADS' &&
      input.type !== 'OTHER',
    planNext: edit && editsRecord && hasPermission(user, TASKS, 'create'),
  };
}

/** What each record module lets the reader see; null without view on it. */
export type SearchScopes = {
  leads: Prisma.LeadWhereInput | null;
  accounts: Prisma.AccountWhereInput | null;
  contacts: Prisma.ContactWhereInput | null;
  deals: Prisma.DealWhereInput | null;
};

/**
 * Search: every word must match the title, or the name of a record the reader
 * may open. A module without view has no branch at all, so a hidden record's
 * name can never be found.
 */
export function searchWhere(
  scopes: SearchScopes,
  search: string,
): Prisma.FollowUpWhereInput[] {
  return search
    .split(/\s+/)
    .filter((word) => word !== '')
    .slice(0, CONTACT_SEARCH_MAX_WORDS)
    .map((word): Prisma.FollowUpWhereInput => {
      const like = { contains: word, mode: 'insensitive' as const };
      const branches: Prisma.FollowUpWhereInput[] = [{ title: like }];
      if (scopes.leads) {
        branches.push({
          lead: { is: { AND: [scopes.leads, { name: like }] } },
        });
      }
      if (scopes.accounts) {
        branches.push({
          account: { is: { AND: [scopes.accounts, { name: like }] } },
        });
      }
      if (scopes.contacts) {
        branches.push({
          contact: {
            is: {
              AND: [
                scopes.contacts,
                { OR: [{ firstName: like }, { lastName: like }] },
              ],
            },
          },
        });
      }
      if (scopes.deals) {
        branches.push({
          deal: { is: { AND: [scopes.deals, { title: like }] } },
        });
      }
      return { OR: branches };
    });
}

/** "Follow-up day 2" becomes a sentence; text that ends in punctuation stays. */
function sentence(text: string): string {
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

export type LogEntry = {
  type: ActivityType;
  subject: string | null;
  body: string;
};

/**
 * What finishing logs in Activity (5.6), or null when nothing is written.
 * Other becomes a note, and only when there is text. A meeting or email takes
 * the title as its subject. Without text the body is the title, then "No
 * answer." or "Reached them."; without an outcome "Done."
 */
export function loggedEntry(input: {
  type: FollowUpType;
  title: string | null;
  text: string | null;
  outcome: FollowUpOutcome | null;
}): LogEntry | null {
  const { type, title, text, outcome } = input;
  if (type === 'OTHER') {
    return text === null ? null : { type: 'NOTE', subject: null, body: text };
  }
  const subject = type === 'MEETING' || type === 'EMAIL' ? title : null;
  if (text !== null) return { type, subject, body: text };
  const result =
    outcome === 'NO_ANSWER'
      ? 'No answer.'
      : outcome === 'REACHED'
        ? 'Reached them.'
        : 'Done.';
  const body = [title === null ? null : sentence(title), result]
    .filter((part): part is string => part !== null)
    .join(' ');
  return { type, subject, body };
}
