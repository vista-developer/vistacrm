"use client";

import { useId } from "react";
import { format } from "date-fns";
import { DatePicker, parseDay } from "@/components/common/DatePicker";
import { Label } from "@/components/ui/label";
import type { SetParams } from "@/lib/list-params";

const RANGE_PATTERN = /^(\d{4}-\d{2}-\d{2})?\.\.(\d{4}-\d{2}-\d{2})?$/;

/** `?key=FROM..TO` (either end may be empty). Bad dates, or an end before the start, are dropped. */
export function readDateRange(raw: string | null): {
  from: string;
  to: string;
} {
  const match = RANGE_PATTERN.exec(raw ?? "");
  const from = match?.[1] && parseDay(match[1]) ? match[1] : "";
  const to = match?.[2] && parseDay(match[2]) ? match[2] : "";
  if (from && to && to < from) return { from: "", to: "" };
  return { from, to };
}

/** The URL value for a date range; null when neither end is set. */
export function writeDateRange(from: string, to: string): string | null {
  return from || to ? `${from}..${to}` : null;
}

/** "3 Dec – 24 Dec 2026", "from 3 Dec 2026" or "until 24 Dec 2026", for a filter chip. */
export function dateRangeText(from: string, to: string): string {
  const start = parseDay(from);
  const end = parseDay(to);
  if (start && end) {
    return start.getFullYear() === end.getFullYear()
      ? `${format(start, "d MMM")} – ${format(end, "d MMM yyyy")}`
      : `${format(start, "d MMM yyyy")} – ${format(end, "d MMM yyyy")}`;
  }
  if (start) return `from ${format(start, "d MMM yyyy")}`;
  if (end) return `until ${format(end, "d MMM yyyy")}`;
  return "";
}

/**
 * Two date fields in one filter cell: records from one day to another, both included. `title`
 * is the visible group name ("Created between"); `verb` makes the field names ("Created from").
 */
export function DateRangeFilter({
  title,
  verb,
  param,
  from,
  to,
  setParams,
}: {
  title: string;
  verb: string;
  param: string;
  from: string;
  to: string;
  setParams: SetParams;
}) {
  const id = useId();
  return (
    <div
      role="group"
      aria-labelledby={`${id}-title`}
      className="flex min-w-0 flex-col gap-1.5 sm:col-span-2"
    >
      <span id={`${id}-title`} className="text-xs text-muted-foreground">
        {title}
      </span>
      <div className="grid grid-cols-2 gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor={`${id}-from`} className="sr-only">
            {verb} from
          </Label>
          <DatePicker
            id={`${id}-from`}
            label={`${verb} from`}
            placeholder="From"
            value={from}
            max={to || undefined}
            onChange={(next) =>
              setParams({ [param]: writeDateRange(next, to) })
            }
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor={`${id}-to`} className="sr-only">
            {verb} until
          </Label>
          <DatePicker
            id={`${id}-to`}
            label={`${verb} until`}
            placeholder="Until"
            value={to}
            min={from || undefined}
            onChange={(next) =>
              setParams({ [param]: writeDateRange(from, next) })
            }
          />
        </div>
      </div>
    </div>
  );
}
