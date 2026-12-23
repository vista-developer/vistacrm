/**
 * Rows to the shapes the screens read (plan 24, 4.3). Pure: no database, no
 * clock. Client names are shown only for companies the reader may see; the
 * caller passes those names in `clientNames`, so a hidden company is `null` and
 * never leaks through a join.
 */
import type { Prisma, ServiceCycleStatus } from '../generated/prisma/client';
import { dateOnly } from '../sales-documents/dates';
import type {
  ClientServiceItem,
  ServiceWorkCard,
  ServiceWorkDetail,
} from './client-services.types';
import { isOpenStatus, isOverdue } from './service-cycle-rules';

export const PERSON_SELECT = { id: true, name: true, isActive: true } as const;

export const WORK_SELECT = {
  id: true,
  clientServiceId: true,
  accountId: true,
  status: true,
  periodStart: true,
  periodEnd: true,
  dueDate: true,
  dueSetByHand: true,
  referenceNumber: true,
  note: true,
  skipReason: true,
  completedOn: true,
  statusChangedAt: true,
  createdAt: true,
  updatedAt: true,
  service: { select: { id: true, name: true } },
  assignee: { select: PERSON_SELECT },
  completedBy: { select: { id: true, name: true } },
  clientService: { select: { frequency: true, status: true } },
  _count: { select: { attachments: true } },
} satisfies Prisma.ServiceCycleSelect;

export type WorkRow = Prisma.ServiceCycleGetPayload<{
  select: typeof WORK_SELECT;
}>;

export const CLIENT_SERVICE_SELECT = {
  id: true,
  accountId: true,
  serviceId: true,
  frequency: true,
  startDate: true,
  endDate: true,
  assigneeId: true,
  dueMonthsAfter: true,
  dueDaysAfter: true,
  nextPeriodStart: true,
  status: true,
  updatedAt: true,
  service: {
    select: {
      id: true,
      name: true,
      archivedAt: true,
      dueMonthsAfter: true,
      dueDaysAfter: true,
    },
  },
  assignee: { select: PERSON_SELECT },
} satisfies Prisma.ClientServiceSelect;

export type ClientServiceRowFull = Prisma.ClientServiceGetPayload<{
  select: typeof CLIENT_SERVICE_SELECT;
}>;

export type WorkViewContext = {
  today: string;
  /** Names of the companies the reader may see, by id. */
  clientNames: ReadonlyMap<string, string>;
  /** `CLIENT_SERVICES.edit` */
  canMove: boolean;
  /** `CLIENT_SERVICES.assign` */
  canAssign: boolean;
};

export function toCard(row: WorkRow, ctx: WorkViewContext): ServiceWorkCard {
  const due = dateOnly(row.dueDate);
  return {
    id: row.id,
    status: row.status,
    periodStart: dateOnly(row.periodStart),
    periodEnd: row.periodEnd === null ? null : dateOnly(row.periodEnd),
    frequency: row.clientService.frequency,
    dueDate: due,
    overdue: isOverdue(row.status, due, ctx.today),
    dueSetByHand: row.dueSetByHand,
    service: { id: row.service.id, name: row.service.name },
    client: {
      id: row.accountId,
      name: ctx.clientNames.get(row.accountId) ?? null,
    },
    assignee: {
      id: row.assignee.id,
      name: row.assignee.name,
      isActive: row.assignee.isActive,
    },
    referenceNumber: row.referenceNumber,
    hasNote: row.note !== null,
    fileCount: row._count.attachments,
    serviceStatus: row.clientService.status,
    updatedAt: row.updatedAt.toISOString(),
    actions: {
      move: ctx.canMove,
      assign: ctx.canAssign,
      changeDue: ctx.canAssign && isOpenStatus(row.status),
    },
  };
}

export function toDetail(
  row: WorkRow,
  ctx: WorkViewContext,
): ServiceWorkDetail {
  return {
    ...toCard(row, ctx),
    clientServiceId: row.clientServiceId,
    completedOn: row.completedOn === null ? null : dateOnly(row.completedOn),
    completedBy:
      row.completedBy === null
        ? null
        : { id: row.completedBy.id, name: row.completedBy.name },
    skipReason: row.skipReason,
    note: row.note,
    statusChangedAt: row.statusChangedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

export type ClientServiceAbilities = {
  /** `CLIENT_SERVICES.create` */
  canCreate: boolean;
  /** `CLIENT_SERVICES.delete` */
  canDelete: boolean;
  /** `CLIENT_SERVICES.assign` */
  canAssign: boolean;
};

export type ClientServiceExtras = {
  openWork: number;
  nextDue: {
    id: string;
    dueDate: string;
    status: ServiceCycleStatus;
  } | null;
  startedWorkUntil: string | null;
};

/** What a reader may do to a client service, from its status and their capabilities. */
export function clientServiceActions(
  row: Pick<ClientServiceRowFull, 'status' | 'frequency'>,
  can: ClientServiceAbilities,
): ClientServiceItem['actions'] {
  const recurring = row.frequency !== 'ONE_TIME';
  const live = row.status !== 'ENDED';
  return {
    change: can.canCreate && live,
    assign: can.canAssign && live,
    pause: can.canDelete && row.status === 'ACTIVE' && recurring,
    resume:
      can.canCreate &&
      (row.status === 'PAUSED' || row.status === 'ENDED') &&
      recurring,
    end: can.canDelete && (row.status === 'ACTIVE' || row.status === 'PAUSED'),
  };
}

export function toClientServiceItem(
  row: ClientServiceRowFull,
  extras: ClientServiceExtras,
  ctx: {
    today: string;
    clientNames: ReadonlyMap<string, string>;
    can: ClientServiceAbilities;
  },
): ClientServiceItem {
  const own = row.dueMonthsAfter !== null && row.dueDaysAfter !== null;
  return {
    id: row.id,
    client: {
      id: row.accountId,
      name: ctx.clientNames.get(row.accountId) ?? null,
    },
    service: {
      id: row.service.id,
      name: row.service.name,
      archived: row.service.archivedAt !== null,
    },
    frequency: row.frequency,
    status: row.status,
    startDate: dateOnly(row.startDate),
    endDate: row.endDate === null ? null : dateOnly(row.endDate),
    nextPeriodStart:
      row.nextPeriodStart === null ? null : dateOnly(row.nextPeriodStart),
    dueRule: own
      ? {
          monthsAfter: row.dueMonthsAfter ?? 0,
          daysAfter: row.dueDaysAfter ?? 0,
          fromCatalog: false,
        }
      : {
          monthsAfter: row.service.dueMonthsAfter,
          daysAfter: row.service.dueDaysAfter,
          fromCatalog: true,
        },
    assignee:
      row.assignee === null
        ? null
        : {
            id: row.assignee.id,
            name: row.assignee.name,
            isActive: row.assignee.isActive,
          },
    openWork: extras.openWork,
    nextDue:
      extras.nextDue === null
        ? null
        : {
            ...extras.nextDue,
            overdue: isOverdue(
              extras.nextDue.status,
              extras.nextDue.dueDate,
              ctx.today,
            ),
          },
    startedWorkUntil: extras.startedWorkUntil,
    updatedAt: row.updatedAt.toISOString(),
    actions: clientServiceActions(row, ctx.can),
  };
}
