export const DEFAULT_TIME_ZONE = "Asia/Dubai";

/** Runs `make` with the zone, or with the default when the browser does not know it. */
function withZone<T>(timeZone: string, make: (zone: string) => T): T {
  try {
    return make(timeZone);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return make(DEFAULT_TIME_ZONE);
  }
}

/** Day headings ("17 Dec 2026") and 12-hour clock times, both in the company's time zone. */
export function dateFormatters(timeZone: string) {
  return withZone(timeZone, (zone) => ({
    day: new Intl.DateTimeFormat("en-AE", {
      timeZone: zone,
      month: "short",
      day: "numeric",
      year: "numeric",
    }),
    clock: new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }),
  }));
}

/**
 * An instant as the company's calendar date ("YYYY-MM-DD") and 24-hour clock time ("HH:mm"),
 * the two values the activity dialog and the API use.
 */
export function companyParts(
  at: string | Date,
  timeZone: string,
): { date: string; time: string } {
  const parts = withZone(timeZone, (zone) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(typeof at === "string" ? new Date(at) : at),
  );
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    time: `${part("hour")}:${part("minute")}`,
  };
}

/** A 12-hour clock time such as "2:30 PM", in the company's time zone. */
export function formatClock(at: string | Date, timeZone: string): string {
  return withZone(timeZone, (zone) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(typeof at === "string" ? new Date(at) : at),
  );
}

/** A calendar day moved by `days`. Works on "YYYY-MM-DD" strings, so no zone is involved. */
export function addDays(day: string, days: number): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date + days))
    .toISOString()
    .slice(0, 10);
}

/** "18 Dec" (or "18 Dec 2027" in another year than `today`), from a "YYYY-MM-DD" day. */
export function shortDay(day: string, today: string): string {
  const [year, month, date] = day.split("-").map(Number);
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(new Date(Date.UTC(year, month - 1, date)));
}

/** "Fri 18 Dec", from a "YYYY-MM-DD" day. */
export function weekdayDay(day: string, today: string): string {
  const [year, month, date] = day.split("-").map(Number);
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(new Date(Date.UTC(year, month - 1, date)));
}
