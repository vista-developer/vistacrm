import { HugeiconsIcon } from "@hugeicons/react";
import { Badge } from "@/components/ui/badge";
import {
  BILLING_CYCLE_STATUS_BADGE,
  BILLING_CYCLE_STATUS_LABEL,
  OVERDUE_BADGE,
} from "@/lib/billing";
import { cn } from "@/lib/utils";
import type { BillingCycleStatus } from "@/types";

/**
 * A period's status: Not paid, Partly paid, Paid or Waived. A period past its due date that still
 * owes money shows "Overdue" instead of the plain word, with an alert icon. The label and icon
 * always show, so colour is never the only signal.
 */
export function BillingCycleStatusBadge({
  status,
  overdue = false,
  className,
}: {
  status: BillingCycleStatus;
  overdue?: boolean;
  className?: string;
}) {
  const showOverdue = overdue && (status === "UNPAID" || status === "PARTIAL");
  const config = showOverdue ? OVERDUE_BADGE : BILLING_CYCLE_STATUS_BADGE[status];
  const variant = "variant" in config ? config.variant : undefined;
  const label = showOverdue
    ? status === "PARTIAL"
      ? "Partly paid, overdue"
      : "Overdue"
    : BILLING_CYCLE_STATUS_LABEL[status];
  return (
    <Badge variant={variant} className={cn("w-fit", config.className, className)}>
      <HugeiconsIcon
        icon={config.icon}
        strokeWidth={2}
        aria-hidden
        data-icon="inline-start"
      />
      {label}
    </Badge>
  );
}
