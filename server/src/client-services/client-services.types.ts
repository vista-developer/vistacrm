/** Mirrored in client/src/types/index.ts (plan 24, 4.3). */
import type { ServiceOutcomeCounts } from './service-cycle-rules';
import type {
  BillingInterval,
  ClientServiceStatus,
  ServiceCycleStatus,
} from '../generated/prisma/client';

export type { BillingInterval, ClientServiceStatus, ServiceCycleStatus };
export type { Paginated } from '../common/types/paginated';

export type PersonRef = { id: string; name: string; isActive: boolean };

/** An assignee with a picture (plan 28d, 4.6). */
export type AssigneeRef = PersonRef & { avatar: { id: string } | null };

export type ClientServiceItem = {
  id: string;
  /** `name` is null outside the reader's ACCOUNTS view scope. */
  client: { id: string; name: string | null };
  service: { id: string; name: string; archived: boolean };
  frequency: BillingInterval;
  status: ClientServiceStatus;
  startDate: string;
  endDate: string | null;
  nextPeriodStart: string | null;
  dueRule: { monthsAfter: number; daysAfter: number; fromCatalog: boolean };
  assignee: AssigneeRef | null;
  /** Work not Done or Skipped, within the reader's scope. */
  openWork: number;
  nextDue: {
    id: string;
    dueDate: string;
    status: ServiceCycleStatus;
    overdue: boolean;
  } | null;
  /** Latest period start of work that was started, or null (Q12). */
  startedWorkUntil: string | null;
  /** The `If-Match` version. */
  updatedAt: string;
  actions: {
    change: boolean;
    assign: boolean;
    pause: boolean;
    resume: boolean;
    end: boolean;
  };
};

export type ServiceWorkCard = {
  id: string;
  status: ServiceCycleStatus;
  periodStart: string;
  periodEnd: string | null;
  frequency: BillingInterval;
  dueDate: string;
  overdue: boolean;
  dueSetByHand: boolean;
  service: { id: string; name: string };
  client: { id: string; name: string | null };
  assignee: AssigneeRef;
  referenceNumber: string | null;
  hasNote: boolean;
  /** Files attached to this work (plan 24, Part B). */
  fileCount: number;
  /** Shows "Service paused" / "Service ended" on the card. */
  serviceStatus: ClientServiceStatus;
  updatedAt: string;
  /** Company date of the open document request (plan 25, Part B), or null. */
  documentsAskedOn: string | null;
  actions: {
    move: boolean;
    assign: boolean;
    changeDue: boolean;
    /** CLIENT_SERVICES send and edit, work open, service ACTIVE, client ACTIVE. */
    ask: boolean;
  };
};

export type ServiceBoardColumn = {
  status: Exclude<ServiceCycleStatus, 'SKIPPED'>;
  total: number;
  items: ServiceWorkCard[];
};

/** DONE holds work completed in the last SERVICE_BOARD_DONE_DAYS days only. */
export type ServiceBoard = { columns: ServiceBoardColumn[] };

/** The first email of a document request, as the sheet shows it (plan 25, 4.3). */
export type DocumentEmailState =
  'SENT' | 'NOT_SENT' | 'MAIL_OFF' | 'NOT_DELIVERED' | 'MAY_NOT_HAVE_ARRIVED';

export type DocumentRequestView = {
  id: string;
  message: string;
  /** YYYY-MM-DD */
  sendBy: string | null;
  requestedAt: string;
  requestedBy: PersonRef;
  email: { state: DocumentEmailState; at: string | null; contacts: number };
  /** The next PLANNED client email, if any. */
  nextReminderAt: string | null;
  /** Null while the request is open. */
  closedAt: string | null;
  closeReason: 'WORK_MOVED' | 'STOPPED' | 'REPLACED' | null;
  actions: { askAgain: boolean; sendAgain: boolean; stop: boolean };
};

export type WorkClientEmailRow = {
  kind: 'DOCUMENT_REQUEST' | 'DOCUMENT_REMINDER';
  state: 'PLANNED' | 'SENT' | 'SKIPPED' | 'NOT_DELIVERED';
  at: string;
  /** Names are never listed. */
  contacts: number;
  note: string | null;
};

export type ServiceWorkDetail = ServiceWorkCard & {
  clientServiceId: string;
  completedOn: string | null;
  completedBy: { id: string; name: string } | null;
  skipReason: string | null;
  note: string | null;
  statusChangedAt: string;
  createdAt: string;
  /** The open request, else the latest closed one within 30 days, else null. */
  documentRequest: DocumentRequestView | null;
  /** Newest first, at most CLIENT_EMAIL_HISTORY_MAX. */
  clientEmails: WorkClientEmailRow[];
  /** Who would be asked now; null when the reader lacks send. */
  askTo: {
    count: number;
    names: string[];
    documentsContacts: boolean;
  } | null;
};

export type ServiceWorkSummary = {
  overdue: number;
  dueNext7Days: number;
  open: number;
  /** Null unless the reader has CLIENT_SERVICES assign at Company scope. */
  servicesWithoutAssignee: number | null;
};

/** Open work split for the dashboard ring (plan 26 A2). */
export type ServiceWorkStates = {
  states: {
    late: number;
    waitingDocuments: number;
    inProgress: number;
    notStarted: number;
  };
  /** Every open WAITING_DOCUMENTS piece, late or not. */
  waitingDocumentsAll: number;
};

export type ServiceWorkHistoryAction =
  | 'STATUS_CHANGED'
  | 'UPDATED'
  | 'ASSIGNED'
  | 'DUE_CHANGED'
  | 'DOCUMENTS_REQUESTED'
  | 'DOCUMENTS_STOPPED';

/** One step in a piece of work's history. Never the note's text. */
export type ServiceWorkHistoryEntry = {
  id: string;
  action: ServiceWorkHistoryAction;
  at: string;
  actor: PersonRef | null;
  fromStatus: ServiceCycleStatus | null;
  toStatus: ServiceCycleStatus | null;
  completedOn: string | null;
  referenceNumber: string | null;
  skipReason: string | null;
  /** UPDATED: the note was changed. */
  noteChanged: boolean;
  fromAssignee: PersonRef | null;
  toAssignee: PersonRef | null;
  fromDue: string | null;
  toDue: string | null;
  /** DUE_CHANGED: why. */
  reason: string | null;
};

export type ServiceWorkHistory = {
  items: ServiceWorkHistoryEntry[];
  nextCursor: string | null;
};

/** Work due in a period by outcome, for the Service work report (plan 26 B). */
export type ServiceOutcomeReport = {
  /** Company today, the day the outcomes were worked out against. */
  today: string;
  totals: ServiceOutcomeCounts;
  /** By due month; only months that have work (the caller adds the empty ones). */
  months: ({ month: string } & ServiceOutcomeCounts)[];
  /** Due most first, then name. */
  byService: ({
    service: { id: string; name: string };
  } & ServiceOutcomeCounts)[];
  /** Due most first, then name; at most `REPORT_STAFF_ROWS`. */
  byPerson: ({
    person: { id: string; name: string; active: boolean };
  } & ServiceOutcomeCounts)[];
};
