import {
  instantValue,
  type ExportColumn,
  YES_NO_LABELS,
  yesNo,
} from '../common/export/export-columns';
import type { ExportSpec } from '../common/export/export-runner';
import {
  archivedLine,
  compact,
  namesLine,
  wordsLine,
  type NameLookup,
} from '../common/export/filter-words';
import type { ListContactsDto } from './dto/list-contacts.dto';
import type { ContactSummary } from './contacts.types';

export const CONTACT_EXPORT_COLUMNS: readonly ExportColumn<ContactSummary>[] = [
  {
    key: 'firstName',
    label: 'First name',
    type: 'text',
    defaultOn: true,
    value: (r) => r.firstName,
  },
  {
    key: 'lastName',
    label: 'Last name',
    type: 'text',
    defaultOn: true,
    value: (r) => r.lastName,
  },
  {
    key: 'email',
    label: 'Email',
    type: 'email',
    defaultOn: true,
    value: (r) => r.email,
  },
  {
    key: 'phone',
    label: 'Phone',
    type: 'phone',
    defaultOn: true,
    value: (r) => r.phone,
  },
  {
    key: 'jobTitle',
    label: 'Job title',
    type: 'text',
    defaultOn: true,
    value: (r) => r.jobTitle,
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
    key: 'isPrimary',
    label: 'Primary contact',
    type: 'enum',
    defaultOn: true,
    enumLabels: YES_NO_LABELS,
    value: (r) => yesNo(r.isPrimary),
  },
  {
    key: 'isBilling',
    label: 'Billing contact',
    type: 'enum',
    defaultOn: true,
    enumLabels: YES_NO_LABELS,
    value: (r) => yesNo(r.isBillingContact),
  },
  {
    key: 'isDocuments',
    label: 'Documents contact',
    type: 'enum',
    defaultOn: true,
    enumLabels: YES_NO_LABELS,
    value: (r) => yesNo(r.isDocumentsContact),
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

export const CONTACT_EXPORT_KEYS: readonly string[] =
  CONTACT_EXPORT_COLUMNS.map((column) => column.key);

export const CONTACT_EXPORT_SPEC: ExportSpec<ContactSummary> = {
  list: 'CONTACTS',
  stem: 'contacts',
  sheetName: 'Contacts',
  listTitle: 'Contacts',
  registry: CONTACT_EXPORT_COLUMNS,
  logName: 'contacts',
};

const ROLE_WORDS = { PRIMARY: 'Primary contact', BILLING: 'Billing contact' };

export type ContactFilterLookups = {
  users: NameLookup;
  tags: NameLookup;
  accounts: NameLookup;
};

/** The list's filters in plain words, for the About sheet only. */
export async function describeContactFilters(
  query: ListContactsDto,
  lookups: ContactFilterLookups,
): Promise<string[]> {
  return compact([
    await namesLine('Assigned to', query.ownerIds, lookups.users),
    await namesLine('Company', query.accountIds, lookups.accounts),
    query.noAccount === true ? 'Company: None' : null,
    await namesLine('Tags', query.tagIds, lookups.tags),
    wordsLine('Role', query.roles, ROLE_WORDS),
    archivedLine(query.archived),
  ]);
}
