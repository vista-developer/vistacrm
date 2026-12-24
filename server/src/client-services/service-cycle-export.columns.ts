import {
  dayValue,
  yesNo,
  YES_NO_LABELS,
  type ExportColumn,
} from '../common/export/export-columns';
import {
  CLIENT_SERVICE_STATUS_LABELS,
  SERVICE_CYCLE_STATUS_LABELS,
  labelOf,
  labelsOf,
} from '../common/export/export-labels';
import type { ExportSpec } from '../common/export/export-runner';
import {
  compact,
  namesLine,
  rangeLine,
  wordsLine,
  type NameLookup,
} from '../common/export/filter-words';
import type { ServiceWorkCard } from './client-services.types';
import type { ListServiceCyclesDto } from './dto/service-cycle.dto';

export const SERVICE_CYCLE_EXPORT_COLUMNS: readonly ExportColumn<ServiceWorkCard>[] =
  [
    {
      key: 'client',
      label: 'Client',
      type: 'text',
      defaultOn: true,
      // A company the reader cannot see has no name: an empty cell.
      value: (r) => r.client.name,
    },
    {
      key: 'service',
      label: 'Service',
      type: 'text',
      defaultOn: true,
      value: (r) => r.service.name,
    },
    {
      key: 'periodStart',
      label: 'Period start',
      type: 'date',
      defaultOn: true,
      value: (r) => dayValue(r.periodStart),
    },
    {
      key: 'periodEnd',
      label: 'Period end',
      type: 'date',
      defaultOn: true,
      value: (r) => dayValue(r.periodEnd),
    },
    {
      key: 'dueDate',
      label: 'Due on',
      type: 'date',
      defaultOn: true,
      value: (r) => dayValue(r.dueDate),
    },
    {
      key: 'overdue',
      label: 'Overdue',
      type: 'enum',
      defaultOn: true,
      enumLabels: YES_NO_LABELS,
      value: (r) => yesNo(r.overdue),
    },
    {
      key: 'status',
      label: 'Status',
      type: 'enum',
      defaultOn: true,
      enumLabels: labelsOf(SERVICE_CYCLE_STATUS_LABELS),
      value: (r) => labelOf(SERVICE_CYCLE_STATUS_LABELS, r.status),
    },
    {
      key: 'referenceNumber',
      label: 'Reference number',
      type: 'text',
      defaultOn: true,
      value: (r) => r.referenceNumber,
    },
    {
      key: 'assignee',
      label: 'Assigned to',
      type: 'text',
      defaultOn: true,
      value: (r) => r.assignee.name,
    },
    {
      key: 'serviceStatus',
      label: 'Service status',
      type: 'enum',
      defaultOn: true,
      enumLabels: labelsOf(CLIENT_SERVICE_STATUS_LABELS),
      value: (r) => labelOf(CLIENT_SERVICE_STATUS_LABELS, r.serviceStatus),
    },
    {
      key: 'id',
      label: 'Record id',
      type: 'text',
      defaultOn: false,
      value: (r) => r.id,
    },
  ];

export const SERVICE_CYCLE_EXPORT_KEYS: readonly string[] =
  SERVICE_CYCLE_EXPORT_COLUMNS.map((column) => column.key);

export const SERVICE_CYCLE_EXPORT_SPEC: ExportSpec<ServiceWorkCard> = {
  list: 'SERVICE_WORK',
  stem: 'service-work',
  sheetName: 'Service work',
  listTitle: 'Service work',
  registry: SERVICE_CYCLE_EXPORT_COLUMNS,
  logName: 'service-cycles',
};

const DUE_WORDS = {
  OVERDUE: 'Overdue',
  NEXT_7_DAYS: 'Next 7 days',
  NEXT_30_DAYS: 'Next 30 days',
  LATER: 'Later',
};

const OUTCOME_WORDS = {
  ON_TIME: 'Done on time',
  DONE_LATE: 'Done late',
  SKIPPED: 'Skipped',
  OPEN: 'Open, not late',
  LATE_NOW: 'Late now',
};

export type ServiceCycleFilterLookups = {
  users: NameLookup;
  accounts: NameLookup;
  services: NameLookup;
};

/** The list's filters in plain words, for the About sheet only. */
export async function describeServiceCycleFilters(
  query: ListServiceCyclesDto,
  lookups: ServiceCycleFilterLookups,
): Promise<string[]> {
  return compact([
    wordsLine('Status', query.statuses, SERVICE_CYCLE_STATUS_LABELS),
    wordsLine('Due', query.due, DUE_WORDS),
    rangeLine('Due between', query.dueFrom, query.dueTo),
    wordsLine('Outcome', query.outcomes, OUTCOME_WORDS),
    await namesLine('Assigned to', query.assigneeIds, lookups.users),
    await namesLine('Service', query.serviceIds, lookups.services),
    await namesLine('Client', query.accountIds, lookups.accounts),
    query.clientServiceIds === undefined ? null : 'Client service: One chosen',
  ]);
}
