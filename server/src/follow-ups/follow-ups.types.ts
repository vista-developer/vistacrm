import type { ReassignEntity } from '../common/constants';
import type {
  FollowUpOutcome,
  FollowUpStatus,
  FollowUpType,
} from '../generated/prisma/client';
import type { Paginated } from '../common/types/paginated';
import type { PersonRef, UserRef } from '../users/users.types';

export type { FollowUpOutcome, FollowUpStatus, FollowUpType };

/** Wire types, mirrored in client/src/types/index.ts (plan 15, section 4). */
export type FollowUpItem = {
  id: string;
  type: FollowUpType;
  title: string | null;
  /** Later steps of a plan: the date they will really get. */
  dueAt: string;
  allDay: boolean;
  status: FollowUpStatus;
  outcome: FollowUpOutcome | null;
  assignee: PersonRef;
  /** Null: added by the plan. */
  createdBy: UserRef | null;
  closedAt: string | null;
  closedBy: UserRef | null;
  /** Null when the reader may not open the record. */
  record: { entity: ReassignEntity; id: string; name: string } | null;
  recordHidden: boolean;
  plan: { step: number; total: number } | null;
  /** The plan step that comes after finishing this one, if any. */
  upNext: {
    type: FollowUpType;
    title: string | null;
    dueAt: string;
  } | null;
  actions: {
    edit: boolean;
    assign: boolean;
    reopen: boolean;
    delete: boolean;
    log: boolean;
    outcome: boolean;
    planNext: boolean;
  };
};

export type RecordFollowUps = Paginated<FollowUpItem> & {
  /** Leads only, otherwise null. Its steps are not repeated in `items`. */
  plan: {
    running: boolean;
    steps: FollowUpItem[];
    suggestUnreachable: boolean;
    actions: { start: boolean; stop: boolean };
  } | null;
};

export type CompleteResult = {
  followUp: FollowUpItem;
  next: FollowUpItem | null;
  suggestUnreachable: boolean;
};

/** What the dashboard reads of the follow-ups list (plan 26): its `DUE` view split at this moment. */
export type FollowUpDueCounts = {
  /** Open and due before now. */
  late: number;
  /** Open and due from now to the end of the company's day. */
  dueToday: number;
};
