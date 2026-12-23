"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { Alert02Icon, Clock01Icon } from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { shortDay } from "@/lib/engagements";
import { cn } from "@/lib/utils";
import type { ServiceCycleStatus } from "@/types";

/**
 * The due date of a piece of work. Open work past its date is a solid red badge with an alert icon
 * and "Overdue · 28 Apr"; open work due today is a solid amber badge; later dates are a plain
 * secondary badge. Done and skipped work shows the date as text. `overdue` comes from the server.
 */
export function ServiceDueBadge({
  dueDate,
  overdue,
  status,
  className,
}: {
  dueDate: string;
  overdue: boolean;
  status?: ServiceCycleStatus;
  className?: string;
}) {
  const today = useCompanyToday();
  const closed = status === "DONE" || status === "SKIPPED";
  const text = shortDay(dueDate);
  if (closed) {
    return (
      <time
        dateTime={dueDate}
        className={cn("text-xs text-muted-foreground", className)}
      >
        {text}
      </time>
    );
  }
  if (overdue) {
    return (
      <Badge
        className={cn(
          "h-6 gap-1.5 border-0 bg-due-overdue px-2.5 text-due-foreground",
          className,
        )}
      >
        <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
        <span>
          Overdue · <time dateTime={dueDate}>{text}</time>
        </span>
      </Badge>
    );
  }
  if (dueDate === today) {
    return (
      <Badge
        className={cn(
          "h-6 gap-1.5 border-0 bg-due-today px-2.5 text-due-foreground",
          className,
        )}
      >
        <HugeiconsIcon icon={Clock01Icon} strokeWidth={2} aria-hidden />
        <span>
          Due today · <time dateTime={dueDate}>{text}</time>
        </span>
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className={cn("h-6 px-2.5", className)}>
      <span className="sr-only">Due </span>
      <time dateTime={dueDate}>{text}</time>
    </Badge>
  );
}
