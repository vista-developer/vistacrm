import {
  instantValue,
  type ExportColumn,
} from '../common/export/export-columns';
import {
  ACCOUNT_STATUS_LABELS,
  COMPANY_SIZE_LABELS,
  INDUSTRY_LABELS,
  labelOf,
  labelsOf,
} from '../common/export/export-labels';
import type { ExportSpec } from '../common/export/export-runner';
import {
  archivedLine,
  compact,
  namesLine,
  wordsLine,
  type NameLookup,
} from '../common/export/filter-words';
import type { AccountDetail, AccountSummary } from './accounts.types';
import type { ListAccountsDto } from './dto/list-accounts.dto';

/** A listed company plus the detail fields the export adds (plan 27, Q6). */
export type AccountExportRow = AccountSummary &
  Pick<
    AccountDetail,
    | 'trn'
    | 'tradeLicenseNumber'
    | 'phone'
    | 'addressLine1'
    | 'addressLine2'
    | 'region'
    | 'postalCode'
  >;

const REGION_NAMES = new Intl.DisplayNames(['en'], { type: 'region' });

/** English name of a country code; the code itself when unknown. */
export function countryText(code: string | null): string | null {
  if (code === null) return null;
  try {
    return REGION_NAMES.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

export const ACCOUNT_EXPORT_COLUMNS: readonly ExportColumn<AccountExportRow>[] =
  [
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
      enumLabels: labelsOf(ACCOUNT_STATUS_LABELS),
      value: (r) => labelOf(ACCOUNT_STATUS_LABELS, r.status),
    },
    {
      key: 'website',
      label: 'Website',
      type: 'text',
      defaultOn: true,
      value: (r) => r.website,
    },
    {
      key: 'phone',
      label: 'Phone',
      type: 'phone',
      defaultOn: true,
      value: (r) => r.phone,
    },
    {
      key: 'industry',
      label: 'Industry',
      type: 'enum',
      defaultOn: true,
      enumLabels: labelsOf(INDUSTRY_LABELS),
      value: (r) => labelOf(INDUSTRY_LABELS, r.industry),
    },
    {
      key: 'size',
      label: 'Size',
      type: 'enum',
      defaultOn: true,
      enumLabels: labelsOf(COMPANY_SIZE_LABELS),
      value: (r) => labelOf(COMPANY_SIZE_LABELS, r.size),
    },
    {
      key: 'trn',
      label: 'TRN',
      type: 'text',
      defaultOn: true,
      value: (r) => r.trn,
    },
    {
      key: 'tradeLicense',
      label: 'Trade license',
      type: 'text',
      defaultOn: true,
      value: (r) => r.tradeLicenseNumber,
    },
    {
      key: 'addressLine1',
      label: 'Address line 1',
      type: 'text',
      defaultOn: false,
      value: (r) => r.addressLine1,
    },
    {
      key: 'addressLine2',
      label: 'Address line 2',
      type: 'text',
      defaultOn: false,
      value: (r) => r.addressLine2,
    },
    {
      key: 'city',
      label: 'City',
      type: 'text',
      defaultOn: true,
      value: (r) => r.city,
    },
    {
      key: 'region',
      label: 'Region',
      type: 'text',
      defaultOn: false,
      value: (r) => r.region,
    },
    {
      key: 'postalCode',
      label: 'Postal code',
      type: 'text',
      defaultOn: false,
      value: (r) => r.postalCode,
    },
    {
      key: 'country',
      label: 'Country',
      type: 'text',
      defaultOn: true,
      value: (r) => countryText(r.country),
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

export const ACCOUNT_EXPORT_KEYS: readonly string[] =
  ACCOUNT_EXPORT_COLUMNS.map((column) => column.key);

export const ACCOUNT_EXPORT_SPEC: ExportSpec<AccountExportRow> = {
  list: 'ACCOUNTS',
  stem: 'companies',
  sheetName: 'Companies',
  listTitle: 'Companies',
  registry: ACCOUNT_EXPORT_COLUMNS,
  logName: 'accounts',
};

export type AccountFilterLookups = { users: NameLookup; tags: NameLookup };

/** The list's filters in plain words, for the About sheet only. */
export async function describeAccountFilters(
  query: ListAccountsDto,
  lookups: AccountFilterLookups,
): Promise<string[]> {
  return compact([
    wordsLine('Status', query.statuses, ACCOUNT_STATUS_LABELS),
    await namesLine('Assigned to', query.ownerIds, lookups.users),
    await namesLine('Tags', query.tagIds, lookups.tags),
    wordsLine('Industry', query.industries, INDUSTRY_LABELS),
    archivedLine(query.archived),
  ]);
}
