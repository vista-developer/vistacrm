"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { RefreshIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import { greetingFor } from "@/lib/dashboard";
import { cn } from "@/lib/utils";

/** The hour (0 to 23) in the company's time zone, never the browser's. */
function companyHour(timeZone: string): number {
  try {
    const hour = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      hourCycle: "h23",
    })
      .formatToParts(new Date())
      .find((part) => part.type === "hour")?.value;
    return Number(hour ?? 12);
  } catch {
    return 12;
  }
}

/** "Wednesday, 23 December 2026", from a company day "YYYY-MM-DD". */
function longDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(Date.UTC(year, month - 1, date)));
}

/**
 * Greeting, today's company date and the refresh button. The page's h1 ("Dashboard") is in the app
 * header, so the greeting is an h2.
 */
export function DashboardHeader({
  firstName,
  today,
  isRefreshing,
  onRefresh,
}: {
  firstName: string | undefined;
  today: string;
  isRefreshing: boolean;
  onRefresh: () => void;
}) {
  const timeZone = useCompanyTimeZone();
  const greeting = greetingFor(companyHour(timeZone));
  return (
    <header className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-xl font-semibold wrap-anywhere md:text-2xl">
          {firstName ? `${greeting}, ${firstName}` : greeting}
        </h2>
        <p className="text-sm text-muted-foreground">{longDay(today)}</p>
      </div>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="max-md:size-11"
        aria-label="Refresh the dashboard"
        disabled={isRefreshing}
        onClick={onRefresh}
      >
        <HugeiconsIcon
          icon={RefreshIcon}
          strokeWidth={2}
          className={cn(isRefreshing && "animate-spin motion-reduce:animate-none")}
          aria-hidden
        />
      </Button>
    </header>
  );
}
