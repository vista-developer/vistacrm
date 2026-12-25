import type {
  MetaBackfillStatus,
  MetaIgnoreReason,
  MetaProblem,
} from '../generated/prisma/client';
import type { UserRef } from '../users/users.types';
import type { MetaFieldMapItem, MetaQuestion } from './meta-field-map';

export type { UserRef, MetaFieldMapItem, MetaQuestion };
export type { Paginated } from '../common/types/paginated';

/** Wire types, mirrored in client/src/types/index.ts (plan 28, 4.1). */
export type MetaFormProblem =
  | 'NO_HOLDING_PERSON'
  | 'HOLDING_PERSON_CANNOT_OWN'
  | 'SOURCE_INACTIVE'
  | 'FORM_NOT_ACTIVE_AT_META';

export type MetaFormItem = {
  id: string;
  metaFormId: string;
  name: string;
  metaStatus: string;
  enabled: boolean;
  source: { id: string; name: string; isActive: boolean } | null;
  holdingOwner: UserRef | null;
  questions: MetaQuestion[];
  fieldMap: MetaFieldMapItem[];
  leadsAdded: number;
  lastLeadAt: string | null;
  backfill: {
    status: MetaBackfillStatus;
    since: string;
    found: number;
    startedBy: UserRef | null;
    finishedAt: string | null;
  } | null;
  problems: MetaFormProblem[];
};

export type MetaPageItem = {
  id: string;
  metaPageId: string;
  name: string;
  businessName: string | null;
  available: boolean;
  selected: boolean;
  subscribed: boolean;
  subscribeError: string | null;
  formsRefreshedAt: string | null;
  forms: MetaFormItem[];
};

export type MetaIntegrationState = {
  configured: boolean;
  status: 'NOT_CONNECTED' | 'CONNECTED' | 'NEEDS_RECONNECT' | 'DISCONNECTED';
  problem: MetaProblem | null;
  missingPermissions: string[];
  facebookUserName: string | null;
  connectedBy: UserRef | null;
  connectedAt: string | null;
  dataAccessExpiresAt: string | null;
  fallbackOwner: UserRef | null;
  lastWebhookAt: string | null;
  counts: { waiting: number; failed: number; addedLast7Days: number };
  pages: MetaPageItem[];
};

export type MetaEventItem = {
  id: string;
  receivedAt: string;
  via: 'WEBHOOK' | 'BACKFILL' | 'RETRY';
  status: 'PENDING' | 'DONE' | 'IGNORED' | 'FAILED';
  ignoredReason: MetaIgnoreReason | null;
  errorText: string | null;
  attempts: number;
  nextAttemptAt: string | null;
  form: { id: string; name: string } | null;
  pageName: string | null;
  platform: 'fb' | 'ig' | null;
  isTest: boolean;
  lead: { id: string; name: string } | null;
  leadHidden: boolean;
  canRetry: boolean;
};

export type MetaDeletionStatus = {
  receivedAt: string;
  completedAt: string | null;
};
