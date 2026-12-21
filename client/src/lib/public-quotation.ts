import { PERIOD_SPOKEN } from "@/lib/money";
import type { ApiError, BillingInterval } from "@/types";

/** Customer wording for an answer the page cannot show. One message for every bad link. */
export const INVALID_QUOTATION_LINK =
  "This link is not valid. Ask for a new one.";

const day = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});
const dayAndTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/** An instant as "21 Dec 2026", in the reader's own time zone (the customer has no company zone). */
export function formatInstantDay(at: string): string {
  const time = new Date(at);
  return Number.isNaN(time.getTime()) ? "" : day.format(time);
}

/** An instant as "21 Dec 2026, 2:05 pm", in the reader's own time zone. */
export function formatInstantDateTime(at: string): string {
  const time = new Date(at);
  return Number.isNaN(time.getTime()) ? "" : dayAndTime.format(time);
}

/** "YYYY-MM-DD" as "31 Dec 2026", with no time zone shift. */
export function formatCalendarDay(value: string): string {
  const [y, m, d] = value.split("-").map(Number);
  if (!y || !m || !d) return value;
  return day.format(new Date(y, m - 1, d));
}

/** "per month", or null for one-time work. */
export function periodWords(interval: BillingInterval): string | null {
  return PERIOD_SPOKEN[interval];
}

/** Keeps a telephone number dialable: digits and a leading plus only. */
export function dialable(phone: string): string {
  const trimmed = phone.trim();
  return (trimmed.startsWith("+") ? "+" : "") + trimmed.replace(/\D/g, "");
}

/** Waiting time for a 429, in plain words. */
export function waitWords(seconds: number | undefined): string {
  if (!seconds) return "a minute";
  if (seconds < 90) return `${seconds} second${seconds === 1 ? "" : "s"}`;
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} minutes`;
}

/** What to show for a failed call that is not a bad link. */
export function publicErrorMessage(error: ApiError): string {
  if (error.status === 429)
    return `Too many tries. Please wait ${waitWords(error.retryAfterSeconds)} and try again.`;
  if (error.status === 0)
    return "Could not reach the server. Check your connection and try again.";
  return error.message;
}
