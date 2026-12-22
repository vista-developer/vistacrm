"use client";

import { VoidReasonDialog } from "@/components/billing/VoidReasonDialog";
import { formatMoney } from "@/lib/money";
import { useVoidPaymentMutation } from "@/store/api/billingApi";
import type { PaymentView } from "@/types";

/**
 * "Remove payment": keeps the payment crossed out with the reason, and the period goes back to
 * what is still unpaid. Not offered for card payments (refund them in Stripe).
 */
export function VoidPaymentDialog({
  open,
  session,
  payment,
  clientStays,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  payment: PaymentView | null;
  /** True when removing this could leave an active client and a won deal behind. */
  clientStays: boolean;
  onClose: () => void;
  onExited: () => void;
}) {
  const [voidPayment] = useVoidPaymentMutation();
  return (
    <VoidReasonDialog
      open={open}
      session={session}
      title="Remove this payment?"
      description={
        (payment
          ? `${formatMoney(payment.amount, payment.currency)} will show crossed out and the period owes it again. `
          : "") +
        (clientStays ? "The client stays active and the deal stays won." : "")
      }
      confirm="Remove payment"
      done="Payment removed"
      onConfirm={(reason) =>
        payment
          ? voidPayment({ id: payment.id, body: { reason } }).unwrap()
          : Promise.resolve()
      }
      onClose={onClose}
      onExited={onExited}
    />
  );
}
