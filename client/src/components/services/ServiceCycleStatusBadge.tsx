import { HugeiconsIcon } from "@hugeicons/react";
import { Badge } from "@/components/ui/badge";
import {
  SERVICE_CYCLE_STATUS_BADGE,
  SERVICE_CYCLE_STATUS_LABEL,
} from "@/lib/service-work";
import { cn } from "@/lib/utils";
import type { ServiceCycleStatus } from "@/types";

/**
 * A piece of work's status: Not started, Waiting for documents, In progress, In review, Done or
 * Skipped. Solid with white text (Not started is an outline). The label and icon always show, so
 * colour is never the only signal. Overdue is not a status: see `ServiceDueBadge`.
 */
export function ServiceCycleStatusBadge({
  status,
  className,
}: {
  status: ServiceCycleStatus;
  className?: string;
}) {
  const config = SERVICE_CYCLE_STATUS_BADGE[status];
  return (
    <Badge
      variant={config.variant}
      className={cn("w-fit", config.className, className)}
    >
      <HugeiconsIcon
        icon={config.icon}
        strokeWidth={2}
        aria-hidden
        data-icon="inline-start"
      />
      {SERVICE_CYCLE_STATUS_LABEL[status]}
    </Badge>
  );
}
