"use client";

import { VoidReasonDialog } from "@/components/billing/VoidReasonDialog";
import { useVoidTaxInvoiceMutation } from "@/store/api/billingApi";
import type { TaxInvoiceView } from "@/types";

/** "Remove tax invoice": keeps it with the reason; the number can be used again. */
export function VoidTaxInvoiceDialog({
  open,
  session,
  cycleId,
  invoice,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  cycleId: string;
  invoice: TaxInvoiceView | null;
  onClose: () => void;
  onExited: () => void;
}) {
  const [voidInvoice] = useVoidTaxInvoiceMutation();
  return (
    <VoidReasonDialog
      open={open}
      session={session}
      title={invoice ? `Remove tax invoice ${invoice.invoiceNumber}?` : "Remove tax invoice?"}
      description="It stays on record, marked as removed with your reason. The number can be used again."
      confirm="Remove tax invoice"
      done="Tax invoice removed"
      onConfirm={(reason) =>
        invoice
          ? voidInvoice({ id: invoice.id, cycleId, body: { reason } }).unwrap()
          : Promise.resolve()
      }
      onClose={onClose}
      onExited={onExited}
    />
  );
}
