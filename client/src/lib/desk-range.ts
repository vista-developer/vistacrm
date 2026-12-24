import { periodError, type ReportPeriod } from "@/lib/reports";

// Date ranges of the Operations desk. Pure; dates are company days "YYYY-MM-DD" and never go
// through a local time zone.

export const DESK_PRESETS = [
  "TODAY",
  "YESTERDAY",
  "THIS_WEEK",
  "THIS_MONTH",
  "LAST_MONTH",
] as const;
export type DeskPreset = (typeof DESK_PRESETS)[number];
export type DeskPresetChoice = DeskPreset | "CUSTOM";

export const DESK_PRESET_LABEL: Record<DeskPresetChoice, string> = {
  TODAY: "Today",
  YESTERDAY: "Yesterday",
  THIS_WEEK: "This week",
  THIS_MONTH: "This month",
  LAST_MONTH: "Last month",
  CUSTOM: "Custom dates",
};

const DAY_MS = 86_400_000;

function utc(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
const key = (date: Date): string => date.toISOString().slice(0, 10);

/** The days a preset covers, worked out from today. The week starts on Monday. */
export function deskPresetRange(
  preset: DeskPreset,
  today: string,
): ReportPeriod {
  const now = utc(today);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  switch (preset) {
    case "TODAY":
      return { from: today, to: today };
    case "YESTERDAY": {
      const day = key(new Date(now.getTime() - DAY_MS));
      return { from: day, to: day };
    }
    case "THIS_WEEK": {
      const sinceMonday = (now.getUTCDay() + 6) % 7;
      return {
        from: key(new Date(now.getTime() - sinceMonday * DAY_MS)),
        to: today,
      };
    }
    case "THIS_MONTH":
      return { from: key(new Date(Date.UTC(year, month, 1))), to: today };
    case "LAST_MONTH":
      return {
        from: key(new Date(Date.UTC(year, month - 1, 1))),
        to: key(new Date(Date.UTC(year, month, 0))),
      };
  }
}

/** Text for an empty table: "No leads received today." and so on. */
export function deskRangeWords(preset: DeskPresetChoice): string {
  switch (preset) {
    case "TODAY":
      return "today";
    case "YESTERDAY":
      return "yesterday";
    case "THIS_WEEK":
      return "this week";
    case "THIS_MONTH":
      return "this month";
    case "LAST_MONTH":
      return "last month";
    case "CUSTOM":
      return "in these dates";
  }
}

export { periodError as deskRangeError };
