import { companyDay } from '../common/company-time';
import {
  instantValue,
  yesNo,
  YES_NO_LABELS,
  type ExportColumn,
} from '../common/export/export-columns';
import {
  FOLLOW_UP_OUTCOME_LABELS,
  FOLLOW_UP_STATUS_LABELS,
  FOLLOW_UP_TYPE_LABELS,
  RECORD_TYPE_LABELS,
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
import type { ListFollowUpsDto } from './dto/follow-up-fields.dto';
import type { FollowUpItem } from './follow-ups.types';

export const FOLLOW_UP_EXPORT_COLUMNS: readonly ExportColumn<FollowUpItem>[] = [
  {
    key: 'type',
    label: 'Type',
    type: 'enum',
    defaultOn: true,
    enumLabels: labelsOf(FOLLOW_UP_TYPE_LABELS),
    value: (r) => labelOf(FOLLOW_UP_TYPE_LABELS, r.type),
  },
  {
    key: 'title',
    label: 'Title',
    type: 'text',
    defaultOn: true,
    value: (r) => r.title,
  },
  {
    key: 'due',
    label: 'Due',
    type: 'datetime',
    defaultOn: true,
    // An all-day follow-up is a date, not a time of day.
    value: (r, ctx) =>
      r.allDay
        ? { day: companyDay(new Date(r.dueAt), ctx.timeZone) }
        : instantValue(r.dueAt),
  },
  {
    key: 'allDay',
    label: 'All day',
    type: 'enum',
    defaultOn: true,
    enumLabels: YES_NO_LABELS,
    value: (r) => yesNo(r.allDay),
  },
  {
    key: 'status',
    label: 'Status',
    type: 'enum',
    defaultOn: true,
    enumLabels: labelsOf(FOLLOW_UP_STATUS_LABELS),
    value: (r) => labelOf(FOLLOW_UP_STATUS_LABELS, r.status),
  },
  {
    key: 'outcome',
    label: 'Outcome',
    type: 'text',
    defaultOn: true,
    value: (r) => labelOf(FOLLOW_UP_OUTCOME_LABELS, r.outcome),
  },
  {
    key: 'recordType',
    label: 'Record type',
    type: 'enum',
    defaultOn: true,
    enumLabels: labelsOf(RECORD_TYPE_LABELS),
    // `record: null` is a record the reader may not open: an empty cell.
    value: (r) =>
      r.record === null ? null : labelOf(RECORD_TYPE_LABELS, r.record.entity),
  },
  {
    key: 'record',
    label: 'Record',
    type: 'text',
    defaultOn: true,
    value: (r) => r.record?.name ?? null,
  },
  {
    key: 'assignee',
    label: 'Assigned to',
    type: 'text',
    defaultOn: true,
    value: (r) => r.assignee.name,
  },
  {
    key: 'createdBy',
    label: 'Added by',
    type: 'text',
    defaultOn: false,
    value: (r) => r.createdBy?.name ?? null,
  },
  {
    key: 'closedAt',
    label: 'Closed on',
    type: 'datetime',
    defaultOn: false,
    value: (r) => instantValue(r.closedAt),
  },
  {
    key: 'closedBy',
    label: 'Closed by',
    type: 'text',
    defaultOn: false,
    value: (r) => r.closedBy?.name ?? null,
  },
  {
    key: 'id',
    label: 'Record id',
    type: 'text',
    defaultOn: false,
    value: (r) => r.id,
  },
];

export const FOLLOW_UP_EXPORT_KEYS: readonly string[] =
  FOLLOW_UP_EXPORT_COLUMNS.map((column) => column.key);

export const FOLLOW_UP_EXPORT_SPEC: ExportSpec<FollowUpItem> = {
  list: 'FOLLOW_UPS',
  stem: 'follow-ups',
  sheetName: 'Follow-ups',
  listTitle: 'Follow-ups',
  registry: FOLLOW_UP_EXPORT_COLUMNS,
  logName: 'follow-ups',
};

/** Query values that are the list's own defaults, not a filter that was set. */
export const FOLLOW_UP_FILTER_DEFAULTS = { view: 'DUE' } as const;

const VIEW_WORDS = {
  DUE: 'Due',
  UPCOMING: 'Upcoming',
  DONE: 'Done',
  ALL: 'All',
};

const DUE_WORDS = { LATE: 'Late', TODAY: 'Due today', OPEN: 'All open' };

export type FollowUpFilterLookups = { users: NameLookup };

/** The list's filters in plain words, for the About sheet only. */
export async function describeFollowUpFilters(
  query: ListFollowUpsDto,
  lookups: FollowUpFilterLookups,
): Promise<string[]> {
  return compact([
    query.due === undefined
      ? wordsLine('Show', [query.view], VIEW_WORDS)
      : wordsLine('Show', [query.due], DUE_WORDS),
    rangeLine('Due between', query.dueFrom, query.dueTo),
    wordsLine('Type', query.types, FOLLOW_UP_TYPE_LABELS),
    await namesLine('Assigned to', query.assigneeIds, lookups.users),
  ]);
}
