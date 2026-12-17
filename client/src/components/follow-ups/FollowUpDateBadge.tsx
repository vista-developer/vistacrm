"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
} from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { describeDue, type DueKind } from "@/lib/follow-ups";
import { cn } from "@/lib/utils";
import type { FollowUpItem } from "@/types";

const SOLID: Record<
  Exclude<DueKind, "UPCOMING">,
  { color: string; icon: typeof Clock01Icon }
> = {
  OVERDUE: { color: "bg-due-overdue", icon: Alert02Icon },
  TODAY: { color: "bg-due-today", icon: Clock01Icon },
  DONE: { color: "bg-due-done", icon: CheckmarkCircle02Icon },
  CANCELLED: { color: "bg-due-cancelled", icon: CancelCircleIcon },
};

/**
 * When a follow-up is due, in the company's time zone. Overdue, Today, done and cancelled are solid
 * badges with white text and an icon, so colour is never the only signal. A later date is a plain
 * `secondary` badge ("Tomorrow", "18 Dec, 2:30 PM"). Leads have only a date, so `allDay` may be left out.
 */
export function FollowUpDateBadge({
  dueAt,
  allDay,
  status,
  closedAt,
  className,
}: {
  dueAt: string;
  allDay?: boolean;
  status?: FollowUpItem["status"];
  closedAt?: string | null;
  className?: string;
}) {
  const timeZone = useCompanyTimeZone();
  const today = useCompanyToday();
  const due = describeDue({ dueAt, allDay, status, closedAt }, timeZone, today);
  if (due.kind === "UPCOMING") {
    return (
      <Badge variant="secondary" className={cn("h-6 px-2.5", className)}>
        {due.text}
      </Badge>
    );
  }
  const solid = SOLID[due.kind];
  return (
    <Badge
      className={cn(
        "h-6 gap-1.5 border-0 px-2.5 text-due-foreground",
        solid.color,
        className,
      )}
    >
      <HugeiconsIcon icon={solid.icon} strokeWidth={2} aria-hidden="true" />
      {due.text}
    </Badge>
  );
}
