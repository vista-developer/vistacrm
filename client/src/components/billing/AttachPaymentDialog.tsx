"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { OptionSelect } from "@/components/common/OptionSelect";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { isApiError } from "@/lib/api-error";
import { periodText } from "@/lib/billing";
import { formatMoney } from "@/lib/money";
import {
  useAttachPaymentMutation,
  useListBillingCyclesQuery,
} from "@/store/api/billingApi";
import type { WaitingPayment } from "@/types";

function Body({
  payment,
  onBusy,
  onClose,
}: {
  payment: WaitingPayment;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const uid = useId();
  const periods = useListBillingCyclesQuery({
    accountIds: payment.client.id,
    statuses: "UNPAID,PARTIAL",
    limit: 100,
    sort: "dueDate",
  });
  const [attach, { isLoading }] = useAttachPaymentMutation();
  const [cycleId, setCycleId] = useState("");
  const [error, setError] = useState("");
  const submitting = useRef(false);

  // Only periods of this deal, in the payment's currency.
  const options = (periods.data?.items ?? [])
    .filter((c) => c.deal.id === payment.deal.id && c.currency === payment.currency)
    .map((c) => ({
      value: c.id,
      label: `${periodText(c.periodStart, c.periodEnd)}, ${formatMoney(c.outstanding, c.currency)} to pay`,
    }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    if (!cycleId) {
      setError("Choose a period");
      return;
    }
    setError("");
    submitting.current = true;
    onBusy(true);
    try {
      await attach({ id: payment.id, body: { billingCycleId: cycleId } }).unwrap();
      toast.success("Payment attached");
      onClose();
    } catch (failure) {
      setError(
        isApiError(failure)
          ? failure.message
          : "Could not attach the payment. Try again.",
      );
    } finally {
      submitting.current = false;
      onBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Attach payment to a period</DialogTitle>
        <DialogDescription>
          {formatMoney(payment.amount, payment.currency)} for {payment.deal.title}.
        </DialogDescription>
      </DialogHeader>
      {periods.isLoading ? (
        <Skeleton className="h-10 w-full" />
      ) : periods.isError ? (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center gap-3">
            The periods could not be loaded.
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void periods.refetch()}
            >
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      ) : options.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No open period of this deal in {payment.currency}.
        </p>
      ) : (
        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-period`}>Period</Label>
          <OptionSelect
            id={`${uid}-period`}
            value={cycleId}
            options={options}
            disabled={isLoading}
            invalid={Boolean(error)}
            onChange={(next) => {
              setCycleId(next);
              setError("");
            }}
          />
        </div>
      )}
      <div aria-live="polite">
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={isLoading} onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={isLoading || options.length === 0}>
          {isLoading ? "Saving…" : "Attach"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Puts a waiting payment on one of its deal's open periods (BILLING edit). Each opening starts fresh. */
export function AttachPaymentDialog({
  open,
  session,
  payment,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  payment: WaitingPayment | null;
  onClose: () => void;
  onExited: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onExited();
      }}
    >
      <DialogContent className="sm:max-w-md" showCloseButton={!busy}>
        {payment ? (
          <Body key={session} payment={payment} onBusy={setBusy} onClose={onClose} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
