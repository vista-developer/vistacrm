/**
 * Clock time in a company's timezone to an instant, with `Intl` only.
 * A clock time that daylight saving skips moves forward by the gap; a repeated
 * one uses the first of the two.
 */

const DAY_MS = 86_400_000;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const cached = formatters.get(timeZone);
  if (cached !== undefined) return cached;
  // Throws RangeError for an unknown zone; callers treat that as a fault.
  const created = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  formatters.set(timeZone, created);
  return created;
}

/** The wall clock of `instant` in the zone, read as if it were UTC. */
function wallClockMs(instant: number, timeZone: string): number {
  const parts = formatterFor(timeZone).formatToParts(new Date(instant));
  const read = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value ?? '0');
  return Date.UTC(
    read('year'),
    read('month') - 1,
    read('day'),
    read('hour'),
    read('minute'),
    read('second'),
  );
}

/** Offset of the zone from UTC at `instant`, in ms (east is positive). */
function offsetAt(instant: number, timeZone: string): number {
  return wallClockMs(instant, timeZone) - Math.floor(instant / 1000) * 1000;
}

export type LocalDate = { year: number; month: number; day: number };

/** `YYYY-MM-DD` as a real calendar date, or null. */
export function parseLocalDate(date: string): LocalDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (match === null) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/**
 * `date` (YYYY-MM-DD) and `time` (HH:mm) in `timeZone` to the instant. Null for
 * an impossible date or time.
 */
export function zonedToInstant(
  date: string,
  time: string,
  timeZone: string,
): Date | null {
  const day = parseLocalDate(date);
  const clock = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (day === null || clock === null) return null;
  const local = Date.UTC(
    day.year,
    day.month - 1,
    day.day,
    Number(clock[1]),
    Number(clock[2]),
  );
  // The offsets on either side of the day, so a change inside it is seen.
  const before = offsetAt(local - DAY_MS, timeZone);
  const after = offsetAt(local + DAY_MS, timeZone);
  const candidates = [...new Set([before, after])]
    .map((offset) => local - offset)
    .filter((instant) => wallClockMs(instant, timeZone) === local)
    .sort((a, b) => a - b);
  // Two fit: the hour repeats, the first wins. None fit: the hour was skipped,
  // so the offset from before the change moves it forward.
  return new Date(candidates[0] ?? local - before);
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0');
}

function formatDay(ms: number): string {
  const date = new Date(ms);
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1, 2)}-${pad(date.getUTCDate(), 2)}`;
}

/** `YYYY-MM-DD` of the company's calendar day that contains `instant`. */
export function companyDay(instant: Date | number, timeZone: string): string {
  const ms = typeof instant === 'number' ? instant : instant.getTime();
  return formatDay(wallClockMs(ms, timeZone));
}

/** `HH:mm` on the company's wall clock at `instant`. */
export function companyClock(instant: Date | number, timeZone: string): string {
  const ms = typeof instant === 'number' ? instant : instant.getTime();
  const wall = new Date(wallClockMs(ms, timeZone));
  return `${pad(wall.getUTCHours(), 2)}:${pad(wall.getUTCMinutes(), 2)}`;
}

/** A calendar date moved by whole days. The date must be valid. */
export function addLocalDays(date: string, days: number): string {
  const day = parseLocalDate(date);
  if (day === null) throw new RangeError('Invalid calendar date');
  return formatDay(Date.UTC(day.year, day.month - 1, day.day) + days * DAY_MS);
}

/** ISO weekday of a calendar date: 1 Monday to 7 Sunday. */
export function isoWeekday(date: string): number {
  const day = parseLocalDate(date);
  if (day === null) throw new RangeError('Invalid calendar date');
  const weekday = new Date(
    Date.UTC(day.year, day.month - 1, day.day),
  ).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

/** The first instant of a company calendar day. */
export function startOfDay(date: string, timeZone: string): Date {
  const start = zonedToInstant(date, '00:00', timeZone);
  if (start === null) throw new RangeError('Invalid calendar date');
  return start;
}

/** The first instant of the company day after the one that contains `now`. */
export function startOfNextDay(now: Date, timeZone: string): Date {
  return startOfDay(addLocalDays(companyDay(now, timeZone), 1), timeZone);
}

/**
 * A `Date` whose UTC fields read the company's local date and time at
 * `instant`. For spreadsheet cells, which have no zone: Excel serials are
 * taken from the UTC fields.
 */
export function companyWallClock(
  instant: Date | number,
  timeZone: string,
): Date {
  const ms = typeof instant === 'number' ? instant : instant.getTime();
  return new Date(wallClockMs(ms, timeZone));
}
