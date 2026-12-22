import { HugeiconsIcon } from "@hugeicons/react";
import {
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  PauseCircleIcon,
} from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { CLIENT_STATUS_LABEL } from "@/lib/engagements";
import type { ClientStatus } from "@/types";

/** Solid with white text, the same tones as the proforma badges (Due, Paid, Overdue). */
const STATUS: Record<
  ClientStatus,
  { variant?: "secondary"; className?: string; icon: typeof Clock01Icon }
> = {
  SETTING_UP: {
    className: "bg-lead-atc text-lead-foreground",
    icon: Clock01Icon,
  },
  ACTIVE: {
    className: "bg-stage-won text-stage-foreground",
    icon: CheckmarkCircle02Icon,
  },
  PAUSED: { variant: "secondary", icon: PauseCircleIcon },
  CHURNED: {
    className: "bg-stage-lost text-stage-foreground",
    icon: CancelCircleIcon,
  },
};

/** A client's status as text and an icon, so colour is never the only signal. */
export function ClientStatusBadge({ status }: { status: ClientStatus }) {
  const config = STATUS[status];
  return (
    <Badge variant={config.variant} className={cn("w-fit", config.className)}>
      <HugeiconsIcon
        icon={config.icon}
        strokeWidth={2}
        data-icon="inline-start"
        aria-hidden
      />
      {CLIENT_STATUS_LABEL[status]}
    </Badge>
  );
}
