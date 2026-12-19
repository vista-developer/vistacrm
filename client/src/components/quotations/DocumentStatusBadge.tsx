import { HugeiconsIcon } from "@hugeicons/react";
import { Badge } from "@/components/ui/badge";
import { STATUS_BADGE, STATUS_LABEL } from "@/lib/quotations";
import { cn } from "@/lib/utils";
import type { QuotationStatus } from "@/types";

/**
 * A quotation's status as a badge: the label and an icon always show, so colour is never the only
 * signal. Replaced (older sent versions) is muted. Proforma (feature 20) reuses it.
 */
export function DocumentStatusBadge({
  status,
  className,
}: {
  status: QuotationStatus;
  className?: string;
}) {
  const { variant, icon, muted } = STATUS_BADGE[status];
  return (
    <Badge
      variant={variant}
      className={cn("w-fit", muted && "text-muted-foreground", className)}
    >
      <HugeiconsIcon
        icon={icon}
        strokeWidth={2}
        aria-hidden
        data-icon="inline-start"
      />
      {STATUS_LABEL[status]}
    </Badge>
  );
}
