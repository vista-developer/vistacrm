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
