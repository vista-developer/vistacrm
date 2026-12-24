import {
  dayValue,
  instantValue,
  moneyValue,
  type ExportColumn,
} from '../common/export/export-columns';
import {
  BILLING_INTERVAL_LABELS,
  DEAL_LOST_REASON_LABELS,
  labelOf,
  labelsOf,
} from '../common/export/export-labels';
import type { ExportSpec } from '../common/export/export-runner';
import {
  archivedLine,
  compact,
  namesLine,
  rangeLine,
  wordsLine,
  type NameLookup,
} from '../common/export/filter-words';
import type { ListDealsDto } from './dto/list-deals.dto';
import type { DealListItem } from './deals.types';

export const DEAL_EXPORT_COLUMNS: readonly ExportColumn<DealListItem>[] = [
  {
    key: 'title',
    label: 'Title',
    type: 'text',
    defaultOn: true,
    value: (r) => r.title,
  },
  {
    key: 'company',
    label: 'Company',
    type: 'text',
    defaultOn: true,
    // A company the reader cannot see is `account: null`: an empty cell.
    value: (r) => r.account?.name ?? null,
  },
  {
    key: 'contact',
    label: 'Contact',
    type: 'text',
    defaultOn: true,
    value: (r) => r.contact?.name ?? null,
  },
  {
    key: 'stage',
    label: 'Stage',
    type: 'text',
    defaultOn: true,
    value: (r) => r.stage.name,
  },
  {
    key: 'netAmount',
    label: 'Amount',
    type: 'money',
    defaultOn: true,
    currencyKey: 'currency',
    value: (r) => moneyValue(r.netAmount),
  },
  {
    key: 'vatAmount',
    label: 'VAT',
    type: 'money',
    defaultOn: true,
    currencyKey: 'currency',
    value: (r) => moneyValue(r.vatAmount),
  },
  {
    key: 'totalAmount',
    label: 'Total',
    type: 'money',
    defaultOn: true,
    currencyKey: 'currency',
    value: (r) => moneyValue(r.totalAmount),
  },
  {
    key: 'currency',
    label: 'Currency',
    type: 'text',
    defaultOn: true,
    value: (r) => r.currency,
  },
  {
    key: 'billing',
    label: 'Billing',
    type: 'enum',
    defaultOn: true,
    enumLabels: labelsOf(BILLING_INTERVAL_LABELS),
    value: (r) => labelOf(BILLING_INTERVAL_LABELS, r.billingInterval),
  },
  {
    key: 'expectedClose',
    label: 'Expected close',
    type: 'date',
    defaultOn: true,
    value: (r) => dayValue(r.expectedCloseDate),
  },
  {
    key: 'lostReason',
    label: 'Lost reason',
    type: 'text',
    defaultOn: false,
    value: (r) => labelOf(DEAL_LOST_REASON_LABELS, r.lostReason),
  },
  {
    key: 'owner',
    label: 'Assigned to',
    type: 'text',
    defaultOn: true,
    value: (r) => r.owner.name,
  },
  {
    key: 'tags',
    label: 'Tags',
    type: 'text',
    defaultOn: true,
    value: (r) => r.tags.map((tag) => tag.name).join('; '),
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

export const DEAL_EXPORT_KEYS: readonly string[] = DEAL_EXPORT_COLUMNS.map(
  (column) => column.key,
);

export const DEAL_EXPORT_SPEC: ExportSpec<DealListItem> = {
  list: 'DEALS',
  stem: 'deals',
  sheetName: 'Deals',
  listTitle: 'Deals',
  registry: DEAL_EXPORT_COLUMNS,
  logName: 'deals',
};

export type DealFilterLookups = {
  users: NameLookup;
  tags: NameLookup;
  accounts: NameLookup;
  stages: NameLookup;
};

/** The list's filters in plain words, for the About sheet only. */
export async function describeDealFilters(
  query: ListDealsDto,
  lookups: DealFilterLookups,
): Promise<string[]> {
  return compact([
    await namesLine('Stage', query.stageIds, lookups.stages),
    await namesLine('Assigned to', query.ownerIds, lookups.users),
    await namesLine('Company', query.accountIds, lookups.accounts),
    await namesLine('Tags', query.tagIds, lookups.tags),
    rangeLine('Added', query.createdFrom, query.createdTo),
    rangeLine('Closed', query.closedFrom, query.closedTo),
    wordsLine('Lost reason', query.lostReasons, DEAL_LOST_REASON_LABELS),
    archivedLine(query.archived),
  ]);
}
