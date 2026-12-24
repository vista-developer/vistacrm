import { companyClock, companyDay } from '../company-time';
import type { AuthUser } from '../types/auth-user';
import type { AboutLine } from './xlsx-writer';

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/** `1 Dec 2026` from a `YYYY-MM-DD` day. */
export function dayInWords(day: string): string {
  const [year, month, date] = day.split('-');
  const name = MONTHS[Number(month) - 1];
  if (year === undefined || date === undefined || name === undefined) {
    return day;
  }
  return `${Number(date)} ${name} ${year}`;
}

/** `24 Dec 2026 14:05` in the company's time. */
export function instantInWords(instant: Date, timeZone: string): string {
  return `${dayInWords(companyDay(instant, timeZone))} ${companyClock(instant, timeZone)}`;
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A sort key such as `-createdAt` in words. */
export function sortInWords(sort: string): string {
  const descending = sort.startsWith('-');
  const field = descending ? sort.slice(1) : sort;
  if (field === 'createdAt')
    return descending ? 'Newest first' : 'Oldest first';
  if (field === 'updatedAt') {
    return descending ? 'Recently changed first' : 'Longest unchanged first';
  }
  const words = capitalise(
    field
      .replace(/([A-Z])/g, ' $1')
      .toLowerCase()
      .trim(),
  );
  return `${words}, ${descending ? 'descending' : 'ascending'}`;
}

export type AboutInput = {
  /** "Leads", or "Reports → Money → Top clients". */
  listTitle: string;
  rows: number;
  /** How many selected rows were sent; null when all matching rows. */
  selection: number | null;
  filters: readonly string[];
  search: string | null;
  sortedBy: string | null;
  user: Pick<AuthUser, 'name' | 'company'>;
  now: Date;
};

/** The About sheet's lines (plan 27, B2.5). The text goes only into the file. */
export function buildAboutLines(input: AboutInput): AboutLine[] {
  const timeZone = input.user.company.timezone;
  const lines: AboutLine[] = [
    { label: 'List', value: input.listTitle },
    { label: 'Rows', value: String(input.rows) },
    {
      label: 'Which rows',
      value:
        input.selection === null
          ? 'All rows matching the filters'
          : `Selected rows only (${input.selection} chosen, ${input.rows} exported)`,
    },
  ];
  if (input.filters.length === 0) {
    lines.push({ label: 'Filters', value: 'None' });
  } else {
    input.filters.forEach((filter, index) =>
      lines.push({ label: index === 0 ? 'Filters' : '', value: filter }),
    );
  }
  lines.push({
    label: 'Search',
    value: input.search === null || input.search === '' ? 'None' : input.search,
  });
  if (input.sortedBy !== null) {
    lines.push({ label: 'Sorted by', value: input.sortedBy });
  }
  lines.push(
    { label: 'Exported at', value: instantInWords(input.now, timeZone) },
    { label: 'Time zone', value: timeZone },
    { label: 'Exported by', value: input.user.name },
  );
  return lines;
}
