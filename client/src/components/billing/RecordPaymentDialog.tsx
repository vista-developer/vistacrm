"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/common/DatePicker";
import { OptionSelect } from "@/components/common/OptionSelect";
import { ScrollDialogContent } from "@/components/common/ScrollDialogContent";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { isApiError } from "@/lib/api-error";
import { checkSignedCopy, formatBytes, SIGNED_COPY_ACCEPT } from "@/lib/attachments";
import { periodText } from "@/lib/billing";
import { formatMoney } from "@/lib/money";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABEL } from "@/lib/proformas";
import { registerUploadProgress } from "@/lib/upload-fetch";
import { useAppDispatch } from "@/store";
import { billingApi } from "@/store/api/billingApi";
import type { BillingCycleDetail, PaymentMethod } from "@/types";

const REFERENCE_MAX = 100;
const NOTE_MAX = 500;
const METHOD_OPTIONS = PAYMENT_METHODS.map((value) => ({
  value,
  label: PAYMENT_METHOD_LABEL[value],
}));

type FieldKey = "amount" | "paidOn" | "method" | "reference" | "note" | "file";
type Errors = Partial<Record<FieldKey, string>>;

function Body({
  cycle,
  onBusy,
  onClose,
}: {
  cycle: BillingCycleDetail;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const uid = useId();
  const today = useCompanyToday();
  const dispatch = useAppDispatch();
  const [saving, setSaving] = useState(false);
  const [amount, setAmount] = useState(cycle.outstanding);
  const [paidOn, setPaidOn] = useState(today);
  const [method, setMethod] = useState<PaymentMethod>("BANK_TRANSFER");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState("");
  const submitting = useRef(false);
  const pending = saving;
  const firstMoney =
    cycle.sequence === 1 && cycle.engagement.status === "PENDING";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    setFailure("");
    const found: Errors = {};
    const trimmed = amount.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(trimmed) || !/[1-9]/.test(trimmed)) {
      found.amount = "Enter an amount above zero, with up to two decimals";
    }
    if (!paidOn) found.paidOn = "Choose the day it was paid";
    else if (paidOn > today) found.paidOn = "Choose today or an earlier day";
    else if (paidOn < "2000-01-01") found.paidOn = "Choose a later day";
    if (reference.trim().length > REFERENCE_MAX)
      found.reference = `Use ${REFERENCE_MAX} characters or fewer`;
    if (note.trim().length > NOTE_MAX)
      found.note = `Use ${NOTE_MAX} characters or fewer`;
    if (file) {
      const problem = checkSignedCopy(file);
      if (problem) found.file = problem;
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    submitting.current = true;
    setSaving(true);
    onBusy(true);
    // One request carries the payment and the optional proof file.
    const progress = file
      ? registerUploadProgress((loaded, total) =>
          setPercent(
            total > 0 ? Math.min(100, Math.floor((loaded / total) * 100)) : 0,
          ),
        )
      : null;
    if (progress) setPercent(0);
    try {
      await dispatch(
        billingApi.endpoints.recordPayment.initiate(
          {
            cycleId: cycle.id,
            body: {
              amount: trimmed,
              paidOn,
              method,
              ...(reference.trim() ? { reference: reference.trim() } : {}),
              ...(note.trim() ? { note: note.trim() } : {}),
            },
            ...(file && progress ? { file, progressKey: progress.key } : {}),
          },
          { track: false },
        ),
      ).unwrap();
      toast.success("Payment recorded");
      onClose();
    } catch (error) {
      if (!isApiError(error)) {
        setFailure("Could not record the payment. Try again.");
        return;
      }
      const placed: Errors = {};
      const fields = error.fieldErrors ?? {};
      for (const key of ["amount", "paidOn", "method", "reference", "note"] as const) {
        const first = fields[key]?.[0];
        if (first) placed[key] = first;
      }
      const fileProblem = fields.file?.[0];
      if (fileProblem) placed.file = fileProblem;
      setErrors(placed);
      setFailure(Object.keys(placed).length > 0 ? "" : error.message);
    } finally {
      progress?.release();
      setPercent(null);
      setSaving(false);
      submitting.current = false;
      onBusy(false);
    }
  }

  const errorText = (key: FieldKey) =>
    errors[key] ? (
      <p id={`${uid}-${key}-error`} role="alert" className="text-sm text-destructive">
        {errors[key]}
      </p>
    ) : null;
  const describedBy = (key: FieldKey) =>
    errors[key] ? `${uid}-${key}-error` : undefined;

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Record payment</DialogTitle>
        <DialogDescription>
          {cycle.client.name}, {periodText(cycle.periodStart, cycle.periodEnd)}.{" "}
          {formatMoney(cycle.outstanding, cycle.currency)} still to pay.
        </DialogDescription>
      </DialogHeader>
      {firstMoney ? (
        <Alert>
          <AlertDescription>
            This makes {cycle.client.name} an active client and moves the deal to
            Won.
          </AlertDescription>
        </Alert>
      ) : null}
      <div className="grid gap-1.5">
        <Label htmlFor={`${uid}-amount`}>
          Amount ({cycle.currency}) of {formatMoney(cycle.amount, cycle.currency)}
        </Label>
        <Input
          id={`${uid}-amount`}
          inputMode="decimal"
          autoComplete="off"
          value={amount}
          disabled={pending}
          className="tabular-nums"
          aria-invalid={errors.amount ? true : undefined}
          aria-describedby={describedBy("amount")}
          onChange={(e) => {
            setAmount(e.target.value);
            setErrors((prev) => ({ ...prev, amount: undefined }));
          }}
        />
        {errorText("amount")}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${uid}-paidOn`}>Paid on</Label>
        <DatePicker
          id={`${uid}-paidOn`}
          label="Paid on"
          value={paidOn}
          max={today}
          required
          disabled={pending}
          invalid={Boolean(errors.paidOn)}
          describedBy={describedBy("paidOn")}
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
          disabled={pending}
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
          maxLength={REFERENCE_MAX}
          disabled={pending}
          aria-invalid={errors.reference ? true : undefined}
          aria-describedby={describedBy("reference")}
          onChange={(e) => {
            setReference(e.target.value);
            setErrors((prev) => ({ ...prev, reference: undefined }));
          }}
        />
        {errorText("reference")}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${uid}-note`}>Note (optional)</Label>
        <Input
          id={`${uid}-note`}
          value={note}
          maxLength={NOTE_MAX}
          disabled={pending}
          aria-invalid={errors.note ? true : undefined}
          aria-describedby={describedBy("note")}
          onChange={(e) => {
            setNote(e.target.value);
            setErrors((prev) => ({ ...prev, note: undefined }));
          }}
        />
        {errorText("note")}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${uid}-file`}>Proof of payment (optional)</Label>
        <Input
          id={`${uid}-file`}
          type="file"
          accept={SIGNED_COPY_ACCEPT}
          disabled={pending}
          aria-invalid={errors.file ? true : undefined}
          aria-describedby={errors.file ? `${uid}-file-error` : `${uid}-file-hint`}
          onChange={(e) => {
            const next = e.target.files?.[0] ?? null;
            setFile(next);
            setErrors((prev) => ({
              ...prev,
              file: next ? (checkSignedCopy(next) ?? undefined) : undefined,
            }));
          }}
        />
        {file && !errors.file ? (
          <p className="text-xs text-muted-foreground">
            {file.name}, {formatBytes(file.size)}
          </p>
        ) : null}
        {percent !== null ? (
          <Progress value={percent} aria-label="Upload progress" />
        ) : null}
        {errors.file ? (
          errorText("file")
        ) : (
          <p id={`${uid}-file-hint`} className="text-xs text-muted-foreground">
            PDF, JPG or PNG, up to 10 MB.
          </p>
        )}
      </div>
      <div aria-live="polite">
        {failure ? (
          <Alert variant="destructive">
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        ) : null}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Record payment"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** "Record payment" on a period: amount (full or part), day, how, reference, note and an optional proof file. Each opening starts fresh. */
export function RecordPaymentDialog({
  open,
  session,
  cycle,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  cycle: BillingCycleDetail | null;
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
      <ScrollDialogContent className="sm:max-w-md" showCloseButton={!busy}>
        {cycle ? (
          <Body key={session} cycle={cycle} onBusy={setBusy} onClose={onClose} />
        ) : null}
      </ScrollDialogContent>
    </Dialog>
  );
}
