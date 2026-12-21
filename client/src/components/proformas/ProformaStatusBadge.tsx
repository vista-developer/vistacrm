import { HugeiconsIcon } from "@hugeicons/react";
import { Badge } from "@/components/ui/badge";
import { PROFORMA_STATE_BADGE, PROFORMA_STATE_LABEL } from "@/lib/proformas";
import { cn } from "@/lib/utils";
import type { ProformaState } from "@/types";

/**
 * A proforma's state as a badge: the label and an icon always show, so colour is never the only
 * signal. Draft and Cancelled are muted; Due, Overdue, Payment processing and Paid are solid with
 * white text. A test payment adds a "Test" badge.
 */
export function ProformaStatusBadge({
  state,
  testMode = false,
  className,
}: {
  state: ProformaState;
  testMode?: boolean;
  className?: string;
}) {
  const { variant, className: tone, icon } = PROFORMA_STATE_BADGE[state];
  return (
    <>
      <Badge variant={variant} className={cn("w-fit", tone, className)}>
        <HugeiconsIcon
          icon={icon}
          strokeWidth={2}
          aria-hidden
          data-icon="inline-start"
        />
        {PROFORMA_STATE_LABEL[state]}
      </Badge>
      {testMode ? (
        <Badge variant="outline" className="w-fit">
          Test
        </Badge>
      ) : null}
    </>
  );
}
