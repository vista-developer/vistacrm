import {
  dayValue,
  instantValue,
  moneyValue,
  type ExportColumn,
} from '../common/export/export-columns';
import {
  BILLING_INTERVAL_LABELS,
  CLIENT_STATUS_LABELS,
  labelOf,
  labelsOf,
} from '../common/export/export-labels';
import type { ExportSpec } from '../common/export/export-runner';
import {
  compact,
  namesLine,
  wordsLine,
  type NameLookup,
} from '../common/export/filter-words';
import type { ListClientsDto } from './dto/list-clients.dto';
import type { ClientListItem } from './clients.types';

export const CLIENT_EXPORT_COLUMNS: readonly ExportColumn<ClientListItem>[] = [
  {
    key: 'name',
    label: 'Name',
    type: 'text',
    defaultOn: true,
    value: (r) => r.name,
  },
  {
    key: 'status',
    label: 'Status',
    type: 'enum',
    defaultOn: true,
    enumLabels: labelsOf(CLIENT_STATUS_LABELS),
    value: (r) => labelOf(CLIENT_STATUS_LABELS, r.status),
  },
  {
    key: 'billing',
    label: 'Billing',
    type: 'enum',
    defaultOn: true,
    enumLabels: labelsOf(BILLING_INTERVAL_LABELS),
    // Null when the reader may not see the price: an empty cell.
    value: (r) =>
      labelOf(BILLING_INTERVAL_LABELS, r.billing?.billingInterval ?? null),
  },
  {
    key: 'amount',
    label: 'Amount',
    type: 'money',
    defaultOn: true,
    currencyKey: 'currency',
    value: (r) => moneyValue(r.billing?.amount ?? null),
  },
  {
    key: 'currency',
    label: 'Currency',
    type: 'text',
    defaultOn: true,
    value: (r) => r.billing?.currency ?? null,
  },
  {
    key: 'startDate',
    label: 'Start date',
    type: 'date',
    defaultOn: true,
    value: (r) => dayValue(r.startDate),
  },
  {
    key: 'owner',
    label: 'Assigned to',
    type: 'text',
    defaultOn: true,
    value: (r) => r.owner.name,
  },
  {
    key: 'createdAt',
    label: 'Added on',
    type: 'datetime',
    defaultOn: true,
    value: (r) => instantValue(r.createdAt),
  },
  {
    key: 'id',
    label: 'Record id',
    type: 'text',
    defaultOn: false,
    value: (r) => r.id,
  },
];

export const CLIENT_EXPORT_KEYS: readonly string[] = CLIENT_EXPORT_COLUMNS.map(
  (column) => column.key,
);

export const CLIENT_EXPORT_SPEC: ExportSpec<ClientListItem> = {
  list: 'CLIENTS',
  stem: 'clients',
  sheetName: 'Clients',
  listTitle: 'Clients',
  registry: CLIENT_EXPORT_COLUMNS,
  logName: 'clients',
};

export type ClientFilterLookups = { users: NameLookup };

/** The list's filters in plain words, for the About sheet only. */
export async function describeClientFilters(
  query: ListClientsDto,
  lookups: ClientFilterLookups,
): Promise<string[]> {
  return compact([
    wordsLine('Status', query.statuses, CLIENT_STATUS_LABELS),
    await namesLine('Assigned to', query.ownerIds, lookups.users),
    wordsLine('Billing', query.intervals, BILLING_INTERVAL_LABELS),
  ]);
}
