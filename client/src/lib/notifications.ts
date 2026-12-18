import { dateFormatters } from "@/lib/company-time";
import { relativeTime } from "@/lib/relative-time";

const WEEK_MS = 7 * 86_400_000;

/** "2 hours ago"; over a week, the date in the company's time zone. */
export function formatNotificationTime(
  at: string,
  timeZone: string,
  now = Date.now(),
): string {
  const time = new Date(at);
  if (now - time.getTime() > WEEK_MS) return dateFormatters(timeZone).day.format(time);
  return relativeTime(time, now);
}
