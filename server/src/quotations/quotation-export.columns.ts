import {
  dayValue,
  instantValue,
  moneyValue,
  type ExportColumn,
} from '../common/export/export-columns';
import {
  BILLING_INTERVAL_LABELS,
  QUOTATION_STATUS_LABELS,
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
import type { ListQuotationsDto } from './dto/list-quotations.dto';
import type { QuotationListItem } from './quotations.types';

export const QUOTATION_EXPORT_COLUMNS: readonly ExportColumn<QuotationListItem>[] =
  [
    {
      key: 'number',
      label: 'Number',
      type: 'text',
      defaultOn: true,
      value: (r) => r.number,
    },
    {
      key: 'version',
      label: 'Version',
      type: 'number',
      defaultOn: true,
      value: (r) => r.version,
    },
    {
      key: 'status',
      label: 'Status',
      type: 'enum',
      defaultOn: true,
      enumLabels: labelsOf(QUOTATION_STATUS_LABELS),
      value: (r) => labelOf(QUOTATION_STATUS_LABELS, r.status),
    },
    {
      key: 'deal',
      label: 'Deal',
      type: 'text',
      defaultOn: true,
      value: (r) => r.deal.title,
    },
    {
      key: 'company',
      label: 'Company',
      type: 'text',
      defaultOn: true,
      value: (r) => r.deal.accountName,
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
      key: 'total',
      label: 'Total',
      type: 'money',
      defaultOn: true,
      currencyKey: 'currency',
      value: (r) => moneyValue(r.total),
    },
    {
      key: 'validUntil',
      label: 'Valid until',
      type: 'date',
      defaultOn: true,
      value: (r) => dayValue(r.validUntil),
    },
    {
      key: 'sentAt',
      label: 'Sent on',
      type: 'datetime',
      defaultOn: true,
      value: (r) => instantValue(r.sentAt),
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

export const QUOTATION_EXPORT_KEYS: readonly string[] =
  QUOTATION_EXPORT_COLUMNS.map((column) => column.key);

export const QUOTATION_EXPORT_SPEC: ExportSpec<QuotationListItem> = {
  list: 'QUOTATIONS',
  stem: 'quotations',
  sheetName: 'Quotations',
  listTitle: 'Quotations',
  registry: QUOTATION_EXPORT_COLUMNS,
  logName: 'quotations',
};

/** Query values that are the list's own defaults, not a filter that was set. */
export const QUOTATION_FILTER_DEFAULTS = { versions: 'LATEST' } as const;

export type QuotationFilterLookups = { users: NameLookup };

/** The list's filters in plain words, for the About sheet only. */
export async function describeQuotationFilters(
  query: ListQuotationsDto,
  lookups: QuotationFilterLookups,
): Promise<string[]> {
  return compact([
    wordsLine('Status', query.statuses, QUOTATION_STATUS_LABELS),
    await namesLine('Deal owner', query.ownerIds, lookups.users),
    query.versions === 'ALL' ? 'Versions: All versions' : null,
    query.expiringWithinDays === undefined
      ? null
      : `Expiring: within ${query.expiringWithinDays} days`,
  ]);
}
