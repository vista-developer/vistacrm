"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/common/DatePicker";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { usePermission } from "@/hooks/usePermission";
import { isApiError } from "@/lib/api-error";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABEL } from "@/lib/proformas";
import { useGetDealEngagementQuery } from "@/store/api/billingApi";
import { useMarkProformaPaidMutation } from "@/store/api/proformasApi";
import type { PaymentMethod, ProformaDetail } from "@/types";

const REFERENCE_MAX_LENGTH = 120;
const METHOD_OPTIONS = PAYMENT_METHODS.map((value) => ({
  value,
  label: PAYMENT_METHOD_LABEL[value],
}));

type FieldKey = "paidOn" | "method" | "reference";

function Body({
  proforma,
  onBusy,
  onClose,
}: {
  proforma: ProformaDetail;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const uid = useId();
  const today = useCompanyToday();
  const [markPaid, { isLoading }] = useMarkProformaPaidMutation();
  const [paidOn, setPaidOn] = useState(today);
  const [method, setMethod] = useState<PaymentMethod>("BANK_TRANSFER");
  const [reference, setReference] = useState("");
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [failure, setFailure] = useState("");
  const submitting = useRef(false);
  const canViewBilling = usePermission("BILLING", "view");
  const { data: setup } = useGetDealEngagementQuery(proforma.deal.id, {
    skip: !canViewBilling || proforma.purpose !== "FIRST_PAYMENT",
  });
  // What the first money does, in words. Nothing is said for a later period or without billing access.
  const firstMoneyNote =
    proforma.purpose !== "FIRST_PAYMENT" || !setup
      ? null
      : setup.engagement?.status === "PENDING"
        ? `This makes ${proforma.deal.accountName} an active client and moves the deal to Won.`
        : setup.engagement === null
          ? "Saved. The client becomes active when it is set up."
          : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    setFailure("");
    const found: Partial<Record<FieldKey, string>> = {};
    if (!paidOn) found.paidOn = "Choose the day it was paid";
    else if (paidOn > today) found.paidOn = "Choose today or an earlier day";
    else if (paidOn < "2000-01-01") found.paidOn = "Choose a later day";
    if (reference.trim().length > REFERENCE_MAX_LENGTH) {
      found.reference = `Use ${REFERENCE_MAX_LENGTH} characters or fewer`;
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    submitting.current = true;
    onBusy(true);
    try {
      await markPaid({
        id: proforma.id,
        dealId: proforma.deal.id,
        quotationId: proforma.quotation?.id ?? null,
        body: {
          paidOn,
          method,
          ...(reference.trim() ? { reference: reference.trim() } : {}),
        },
      }).unwrap();
      toast.success("Marked as paid");
      onClose();
    } catch (error) {
      if (!isApiError(error)) {
        setFailure("Could not mark as paid. Try again.");
        return;
      }
      const placed: Partial<Record<FieldKey, string>> = {};
      const fields = error.fieldErrors ?? {};
      if (fields.paidOn?.[0]) placed.paidOn = fields.paidOn[0];
      if (fields.method?.[0]) placed.method = fields.method[0];
      if (fields.reference?.[0]) placed.reference = fields.reference[0];
      setErrors(placed);
      setFailure(Object.keys(placed).length > 0 ? "" : error.message);
    } finally {
      submitting.current = false;
      onBusy(false);
    }
  }

  const errorText = (key: FieldKey) =>
    errors[key] ? (
      <p
        id={`${uid}-${key}-error`}
        role="alert"
        className="text-sm text-destructive"
      >
        {errors[key]}
      </p>
    ) : null;

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Mark {proforma.number} as paid</DialogTitle>
        <DialogDescription>
          Use this when the client paid in another way, such as a bank transfer.
        </DialogDescription>
      </DialogHeader>
      {firstMoneyNote ? (
        <Alert>
          <AlertDescription>{firstMoneyNote}</AlertDescription>
        </Alert>
      ) : null}
      <div className="grid gap-1.5">
        <Label htmlFor={`${uid}-paidOn`}>Paid on</Label>
        <DatePicker
          id={`${uid}-paidOn`}
          label="Paid on"
          value={paidOn}
          max={today}
          required
          disabled={isLoading}
          invalid={Boolean(errors.paidOn)}
          describedBy={errors.paidOn ? `${uid}-paidOn-error` : undefined}
          onChange={(day) => {
            setPaidOn(day);
            setErrors((prev) => ({ ...prev, paidOn: undefined }));
          }}
        />
        {errorText("paidOn")}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${uid}-method`}>How it was paid</Label>
        <OptionSelect
          id={`${uid}-method`}
          value={method}
          options={METHOD_OPTIONS}
          disabled={isLoading}
          invalid={Boolean(errors.method)}
          onChange={(next) => setMethod(next as PaymentMethod)}
        />
        {errorText("method")}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${uid}-reference`}>Reference (optional)</Label>
        <Input
          id={`${uid}-reference`}
          value={reference}
          maxLength={REFERENCE_MAX_LENGTH}
          disabled={isLoading}
          aria-invalid={errors.reference ? true : undefined}
          aria-describedby={errors.reference ? `${uid}-reference-error` : undefined}
          onChange={(e) => {
            setReference(e.target.value);
            setErrors((prev) => ({ ...prev, reference: undefined }));
          }}
        />
        {errorText("reference")}
      </div>
      <div aria-live="polite">
        {failure ? (
          <Alert variant="destructive">
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        ) : null}
      </div>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={isLoading}
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={isLoading}>
          {isLoading ? "Saving…" : "Mark as paid"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** "Mark as paid": the day, how it was paid and a reference. Stays mounted and is driven by `open`; each opening starts fresh. */
export function MarkProformaPaidDialog({
  open,
  session,
  proforma,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  proforma: ProformaDetail | null;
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
        {proforma ? (
          <Body
            key={session}
            proforma={proforma}
            onBusy={setBusy}
            onClose={onClose}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
