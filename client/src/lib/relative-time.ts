const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const dateOnly = new Intl.DateTimeFormat("en-AE", { dateStyle: "medium" });
const dateTime = new Intl.DateTimeFormat("en-AE", {
  dateStyle: "medium",
  timeStyle: "short",
});

/** "just now", "5 minutes ago", "yesterday", then a plain date after about a month. */
export function relativeTime(at: string | Date, now = Date.now()): string {
  const time = typeof at === "string" ? new Date(at) : at;
  const seconds = Math.round((time.getTime() - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 45) return "just now";
  if (abs < 3600) return relative.format(Math.round(seconds / 60), "minute");
  if (abs < 86_400) return relative.format(Math.round(seconds / 3600), "hour");
  if (abs < 30 * 86_400)
    return relative.format(Math.round(seconds / 86_400), "day");
  return dateOnly.format(time);
}

/** Full date and time for a `title` attribute; pass `useCompanyTimeZone()` for the firm's clock. */
export function fullDateTime(at: string | Date, timeZone?: string): string {
  const format = timeZone
    ? new Intl.DateTimeFormat("en-AE", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone,
      })
    : dateTime;
  return format.format(typeof at === "string" ? new Date(at) : at);
}
