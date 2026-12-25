import {
  instantValue,
  type ExportColumn,
} from '../common/export/export-columns';
import {
  LEAD_STATUS_LABELS,
  labelOf,
  labelsOf,
} from '../common/export/export-labels';
import {
  archivedLine,
  compact,
  namesLine,
  rangeLine,
  wordsLine,
  type NameLookup,
} from '../common/export/filter-words';
import type { ExportSpec } from '../common/export/export-runner';
import type { ListLeadsDto } from './dto/list-leads.dto';
import type { LeadListItem } from './leads.types';

/** A listed lead plus the detail field the export adds (plan 27, Q6). */
export type LeadExportRow = LeadListItem & { requirement: string | null };

export const LEAD_EXPORT_COLUMNS: readonly ExportColumn<LeadExportRow>[] = [
  {
    key: 'name',
    label: 'Name',
    type: 'text',
    defaultOn: true,
    value: (r) => r.name,
  },
  {
    key: 'companyName',
    label: 'Company name',
    type: 'text',
    defaultOn: true,
    value: (r) => r.companyName,
  },
  {
    key: 'jobTitle',
    label: 'Job title',
    type: 'text',
    defaultOn: true,
    value: (r) => r.jobTitle,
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
    key: 'source',
    label: 'Source',
    type: 'text',
    defaultOn: true,
    value: (r) => r.source?.name ?? null,
  },
  {
    key: 'status',
    label: 'Status',
    type: 'enum',
    defaultOn: true,
    enumLabels: labelsOf(LEAD_STATUS_LABELS),
    value: (r) => labelOf(LEAD_STATUS_LABELS, r.status),
  },
  {
    key: 'needsAssigning',
    label: 'Needs assigning',
    type: 'text',
    defaultOn: false,
    value: (r) => (r.needsAssigning ? 'Yes' : null),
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
    key: 'requirement',
    label: 'Requirement',
    type: 'text',
    defaultOn: false,
    value: (r) => r.requirement,
  },
  {
    key: 'nextFollowUp',
    label: 'Next follow-up',
    type: 'datetime',
    defaultOn: true,
    value: (r) => instantValue(r.nextFollowUpAt),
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

export const LEAD_EXPORT_KEYS: readonly string[] = LEAD_EXPORT_COLUMNS.map(
  (column) => column.key,
);

const FOLLOW_UP_WORDS = {
  OVERDUE: 'Overdue',
  TODAY: 'Today',
  UPCOMING: 'Upcoming',
  NONE: 'No follow-up',
} as const;

export type LeadFilterLookups = {
  users: NameLookup;
  tags: NameLookup;
  sources: NameLookup;
};

/** The list's filters in plain words, for the About sheet only. */
export async function describeLeadFilters(
  query: ListLeadsDto,
  lookups: LeadFilterLookups,
): Promise<string[]> {
  return compact([
    wordsLine('Status', query.statuses, LEAD_STATUS_LABELS),
    await namesLine('Assigned to', query.ownerIds, lookups.users),
    await namesLine('Source', query.sourceIds, lookups.sources),
    await namesLine('Tags', query.tagIds, lookups.tags),
    wordsLine('Follow-up', query.followUps, FOLLOW_UP_WORDS),
    rangeLine('Added', query.createdFrom, query.createdTo),
    query.needsAssigning === 'true' ? 'Needs assigning: Yes' : null,
    archivedLine(query.archived),
  ]);
}

export const LEAD_EXPORT_SPEC: ExportSpec<LeadExportRow> = {
  list: 'LEADS',
  stem: 'leads',
  sheetName: 'Leads',
  listTitle: 'Leads',
  registry: LEAD_EXPORT_COLUMNS,
  logName: 'leads',
};
