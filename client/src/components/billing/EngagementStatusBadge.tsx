import { HugeiconsIcon } from "@hugeicons/react";
import {
  CheckmarkCircle02Icon,
  Clock01Icon,
  PauseCircleIcon,
  StopCircleIcon,
} from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import { ENGAGEMENT_STATUS_LABEL } from "@/lib/engagements";
import { cn } from "@/lib/utils";
import type { EngagementStatus } from "@/types";

/** Solid with white text while it matters; Paused and Ended are muted. */
const STATUS: Record<
  EngagementStatus,
  { variant?: "secondary"; className?: string; icon: typeof Clock01Icon }
> = {
  PENDING: { className: "bg-lead-atc text-lead-foreground", icon: Clock01Icon },
  ACTIVE: {
    className: "bg-stage-won text-stage-foreground",
    icon: CheckmarkCircle02Icon,
  },
  PAUSED: { variant: "secondary", icon: PauseCircleIcon },
  ENDED: { variant: "secondary", icon: StopCircleIcon },
};

/** The state of a client setup, as text and an icon. */
export function EngagementStatusBadge({
  status,
}: {
  status: EngagementStatus;
}) {
  const config = STATUS[status];
  return (
    <Badge variant={config.variant} className={cn("w-fit", config.className)}>
      <HugeiconsIcon
        icon={config.icon}
        strokeWidth={2}
        data-icon="inline-start"
        aria-hidden
      />
      {ENGAGEMENT_STATUS_LABEL[status]}
    </Badge>
  );
}
