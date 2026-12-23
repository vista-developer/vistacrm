/** Mirrored in client/src/types/index.ts (plan 24, 4.3). */
import type {
  BillingInterval,
  ClientServiceStatus,
  ServiceCycleStatus,
} from '../generated/prisma/client';

export type { BillingInterval, ClientServiceStatus, ServiceCycleStatus };
export type { Paginated } from '../common/types/paginated';

export type PersonRef = { id: string; name: string; isActive: boolean };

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
  assignee: PersonRef | null;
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
  assignee: PersonRef;
  referenceNumber: string | null;
  hasNote: boolean;
  /** Files attached to this work (plan 24, Part B). */
  fileCount: number;
  /** Shows "Service paused" / "Service ended" on the card. */
  serviceStatus: ClientServiceStatus;
  updatedAt: string;
  actions: { move: boolean; assign: boolean; changeDue: boolean };
};

export type ServiceBoardColumn = {
  status: Exclude<ServiceCycleStatus, 'SKIPPED'>;
  total: number;
  items: ServiceWorkCard[];
};

/** DONE holds work completed in the last SERVICE_BOARD_DONE_DAYS days only. */
export type ServiceBoard = { columns: ServiceBoardColumn[] };

export type ServiceWorkDetail = ServiceWorkCard & {
  clientServiceId: string;
  completedOn: string | null;
  completedBy: { id: string; name: string } | null;
  skipReason: string | null;
  note: string | null;
  statusChangedAt: string;
  createdAt: string;
};

export type ServiceWorkSummary = {
  overdue: number;
  dueNext7Days: number;
  open: number;
  /** Null unless the reader has CLIENT_SERVICES assign at Company scope. */
  servicesWithoutAssignee: number | null;
};

export type ServiceWorkHistoryAction =
  'STATUS_CHANGED' | 'UPDATED' | 'ASSIGNED' | 'DUE_CHANGED';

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
