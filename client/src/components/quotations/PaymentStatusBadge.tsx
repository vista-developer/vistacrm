import { HugeiconsIcon } from "@hugeicons/react";
import {
  CheckmarkCircle02Icon,
  Clock01Icon,
} from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import type { QuotationListItem } from "@/types";

/**
 * "Paid" or "Payment processing" beside a quotation's status: solid colour, white text and an icon,
 * so colour is never the only signal. A test payment adds a "Test" badge. Renders nothing without one.
 */
export function PaymentStatusBadge({
  payment,
}: {
  payment: QuotationListItem["payment"];
}) {
  if (!payment) return null;
  const paid = payment.status === "PAID";
  return (
    <>
      <Badge
        className={
          paid
            ? "w-fit bg-stage-won text-stage-foreground"
            : "w-fit bg-lead-atc text-lead-foreground"
        }
      >
        <HugeiconsIcon
          icon={paid ? CheckmarkCircle02Icon : Clock01Icon}
          strokeWidth={2}
          aria-hidden
          data-icon="inline-start"
        />
        {paid ? "Paid" : "Payment processing"}
      </Badge>
      {payment.testMode ? (
        <Badge variant="outline" className="w-fit">
          Test
        </Badge>
      ) : null}
    </>
  );
}
