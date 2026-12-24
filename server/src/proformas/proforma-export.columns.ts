import {
  dayValue,
  instantValue,
  moneyValue,
  type ExportColumn,
} from '../common/export/export-columns';
import {
  PROFORMA_PURPOSE_LABELS,
  PROFORMA_STATE_LABELS,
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
import type { ListProformasDto } from './dto/list-proformas.dto';
import type { ProformaListItem } from './proformas.types';

export const PROFORMA_EXPORT_COLUMNS: readonly ExportColumn<ProformaListItem>[] =
  [
    {
      key: 'number',
      label: 'Number',
      type: 'text',
      defaultOn: true,
      value: (r) => r.number,
    },
    {
      key: 'status',
      label: 'Status',
      type: 'enum',
      defaultOn: true,
      enumLabels: labelsOf(PROFORMA_STATE_LABELS),
      value: (r) => labelOf(PROFORMA_STATE_LABELS, r.state),
    },
    {
      key: 'purpose',
      label: 'Purpose',
      type: 'enum',
      defaultOn: true,
      enumLabels: labelsOf(PROFORMA_PURPOSE_LABELS),
      value: (r) => labelOf(PROFORMA_PURPOSE_LABELS, r.purpose),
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
      key: 'currency',
      label: 'Currency',
      type: 'text',
      defaultOn: true,
      value: (r) => r.currency,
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
      key: 'dueOn',
      label: 'Due on',
      type: 'date',
      defaultOn: true,
      value: (r) => dayValue(r.dueOn),
    },
    {
      key: 'paidOn',
      label: 'Paid on',
      type: 'date',
      defaultOn: true,
      value: (r) => dayValue(r.paidOn),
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

export const PROFORMA_EXPORT_KEYS: readonly string[] =
  PROFORMA_EXPORT_COLUMNS.map((column) => column.key);

export const PROFORMA_EXPORT_SPEC: ExportSpec<ProformaListItem> = {
  list: 'PROFORMAS',
  stem: 'proformas',
  sheetName: 'Proformas',
  listTitle: 'Proformas',
  registry: PROFORMA_EXPORT_COLUMNS,
  logName: 'proformas',
};

export type ProformaFilterLookups = { users: NameLookup };

/** The list's filters in plain words, for the About sheet only. */
export async function describeProformaFilters(
  query: ListProformasDto,
  lookups: ProformaFilterLookups,
): Promise<string[]> {
  return compact([
    wordsLine('Status', query.states, PROFORMA_STATE_LABELS),
    await namesLine('Deal owner', query.ownerIds, lookups.users),
  ]);
}
