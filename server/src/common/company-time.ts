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
