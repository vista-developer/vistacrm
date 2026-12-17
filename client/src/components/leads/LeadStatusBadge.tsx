import { HugeiconsIcon } from "@hugeicons/react";
import {
  CallOutgoing01Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  CircleIcon,
  Message01Icon,
  SpamIcon,
  UserCheck01Icon,
} from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import { LEAD_STATUS_LABEL } from "@/lib/leads";
import { cn } from "@/lib/utils";
import type { LeadStatus } from "@/types";

export const LEAD_STATUS_ICON: Record<LeadStatus, typeof CircleIcon> = {
  NEW: CircleIcon,
  ATC: CallOutgoing01Icon,
  CONTACTED: Message01Icon,
  QUALIFIED: CheckmarkCircle02Icon,
  UNQUALIFIED: CancelCircleIcon,
  JUNK: SpamIcon,
  CONVERTED: UserCheck01Icon,
};

/** Status as a solid badge: the status colour, white text and an icon, so colour is not the only signal. */
const LEAD_STATUS_COLOR: Record<LeadStatus, string> = {
  NEW: "bg-lead-new text-lead-foreground",
  ATC: "bg-lead-atc text-lead-foreground",
  CONTACTED: "bg-lead-contacted text-lead-foreground",
  QUALIFIED: "bg-lead-qualified text-lead-foreground",
  UNQUALIFIED: "bg-lead-unqualified text-lead-foreground",
  JUNK: "bg-lead-junk text-lead-foreground",
  CONVERTED: "bg-lead-converted text-lead-foreground",
};

export const LEAD_STATUS_DOT: Record<LeadStatus, string> = {
  NEW: "bg-lead-new",
  ATC: "bg-lead-atc",
  CONTACTED: "bg-lead-contacted",
  QUALIFIED: "bg-lead-qualified",
  UNQUALIFIED: "bg-lead-unqualified",
  JUNK: "bg-lead-junk",
  CONVERTED: "bg-lead-converted",
};

export function LeadStatusBadge({
  status,
  className,
}: {
  status: LeadStatus;
  className?: string;
}) {
  return (
    <Badge
      className={cn(
        "h-6 gap-1.5 border-0 px-3",
        LEAD_STATUS_COLOR[status],
        className,
      )}
    >
      <HugeiconsIcon
        icon={LEAD_STATUS_ICON[status]}
        strokeWidth={2}
        aria-hidden
        className="size-3! text-lead-foreground"
      />
      {LEAD_STATUS_LABEL[status]}
    </Badge>
  );
}
