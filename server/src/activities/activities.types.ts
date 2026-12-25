import type { HistoryItem } from '../audit/audit.types';
import type { ReassignEntity } from '../common/constants';
import type { ActivityType } from '../generated/prisma/client';
import type { PersonRef } from '../users/users.types';

/** Wire types, mirrored in client/src/types/index.ts (plan 14, section 4). */
export type ActivityOrigin = {
  entity: ReassignEntity;
  id: string;
  name: string;
};

export type TimelineActivity = {
  kind: 'ACTIVITY';
  id: string;
  type: ActivityType;
  /** occurredAt */
  at: string;
  subject: string | null;
  body: string;
  author: PersonRef;
  editedAt: string | null;
  /** Null when it was logged on the record being viewed. */
  origin: ActivityOrigin | null;
  actions: { edit: boolean; delete: boolean };
};

export type TimelineChange = { kind: 'CHANGE' } & HistoryItem;

export type TimelineItem = TimelineActivity | TimelineChange;

export type Timeline = { items: TimelineItem[]; nextCursor: string | null };
