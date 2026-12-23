import { HugeiconsIcon } from "@hugeicons/react";
import { Badge } from "@/components/ui/badge";
import {
  CLIENT_SERVICE_STATUS_BADGE,
  CLIENT_SERVICE_STATUS_LABEL,
} from "@/lib/service-work";
import { cn } from "@/lib/utils";
import type { ClientServiceStatus } from "@/types";

/**
 * A client service's status: Starts with first payment, Active, Paused or Ended. Lists do not draw
 * Active (the common case); the side sheet does. Label and icon always show.
 */
export function ClientServiceStatusBadge({
  status,
  className,
}: {
  status: ClientServiceStatus;
  className?: string;
}) {
  const config = CLIENT_SERVICE_STATUS_BADGE[status];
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
      {CLIENT_SERVICE_STATUS_LABEL[status]}
    </Badge>
  );
}
