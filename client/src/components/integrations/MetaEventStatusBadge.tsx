import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Cancel01Icon,
} from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import { META_EVENT_STATUS_LABEL } from "@/lib/integrations";
import type { MetaEventStatus } from "@/types";

const BADGE: Record<
  MetaEventStatus,
  { variant: "default" | "destructive" | "secondary" | "outline"; icon: typeof Clock01Icon }
> = {
  DONE: { variant: "default", icon: CheckmarkCircle02Icon },
  PENDING: { variant: "secondary", icon: Clock01Icon },
  IGNORED: { variant: "outline", icon: Cancel01Icon },
  FAILED: { variant: "destructive", icon: Alert02Icon },
};

/** Added, Waiting, Skipped or Failed, with an icon; a Test badge sits beside it for test leads. */
export function MetaEventStatusBadge({
  status,
  isTest,
}: {
  status: MetaEventStatus;
  isTest: boolean;
}) {
  const { variant, icon } = BADGE[status];
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Badge variant={variant} className="h-6 gap-1.5 px-2.5">
        <HugeiconsIcon icon={icon} strokeWidth={2} aria-hidden />
        {META_EVENT_STATUS_LABEL[status]}
      </Badge>
      {isTest ? (
        <Badge variant="outline" className="h-6 px-2.5">
          Test
        </Badge>
      ) : null}
    </span>
  );
}
