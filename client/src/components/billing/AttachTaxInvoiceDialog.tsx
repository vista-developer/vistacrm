"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/common/DatePicker";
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
import { formatBytes } from "@/lib/attachments";
import { checkPdf, periodText } from "@/lib/billing";
import { addAmountsPreview, formatMoney, sameAmount } from "@/lib/money";
import { registerUploadProgress } from "@/lib/upload-fetch";
import { useAppDispatch } from "@/store";
import { billingApi } from "@/store/api/billingApi";
import type { BillingCycleDetail } from "@/types";

const NUMBER_MAX = 50;
const MONEY = /^\d+(\.\d{1,2})?$/;

type FieldKey = "file" | "invoiceNumber" | "issueDate" | "subtotal" | "vatAmount";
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
  const [file, setFile] = useState<File | null>(null);
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [issueDate, setIssueDate] = useState(today);
  const [subtotal, setSubtotal] = useState("");
  const [vatAmount, setVatAmount] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState("");
  const [percent, setPercent] = useState<number | null>(null);
  const submitting = useRef(false);
  const pending = percent !== null;

  const total = addAmountsPreview(subtotal, vatAmount);
  const differs = total !== null && !sameAmount(total, cycle.amount);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    setFailure("");
    const found: Errors = {};
    if (!file) found.file = "Choose the PDF from Tally";
    else {
      const problem = checkPdf(file);
      if (problem) found.file = problem;
    }
    const number = invoiceNumber.trim();
    if (!number) found.invoiceNumber = "Enter the invoice number";
    else if (number.length > NUMBER_MAX)
      found.invoiceNumber = `Use ${NUMBER_MAX} characters or fewer`;
    if (!issueDate) found.issueDate = "Choose the issue date";
    else if (issueDate > today)
      found.issueDate = "The issue date cannot be in the future";
    if (!MONEY.test(subtotal.trim()))
      found.subtotal = "Enter the amount before VAT, such as 1000 or 1000.50";
    if (!MONEY.test(vatAmount.trim()))
      found.vatAmount = "Enter the VAT amount, or 0";
    setErrors(found);
    if (Object.keys(found).length > 0 || !file) return;

    submitting.current = true;
    onBusy(true);
    setPercent(0);
    const progress = registerUploadProgress((loaded, size) =>
      setPercent(size > 0 ? Math.min(100, Math.floor((loaded / size) * 100)) : 0),
    );
    try {
      await dispatch(
        billingApi.endpoints.attachTaxInvoice.initiate(
          {
            cycleId: cycle.id,
            file,
            invoiceNumber: number,
            issueDate,
            subtotal: subtotal.trim(),
            vatAmount: vatAmount.trim(),
            progressKey: progress.key,
          },
          { track: false },
        ),
      ).unwrap();
      toast.success("Tax invoice attached");
      onClose();
    } catch (error) {
      if (!isApiError(error)) {
        setFailure("Could not attach the tax invoice. Try again.");
        return;
      }
      const placed: Errors = {};
      for (const key of ["file", "invoiceNumber", "issueDate", "subtotal", "vatAmount"] as const) {
        const first = error.fieldErrors?.[key]?.[0];
        if (first) placed[key] = first;
      }
      setErrors(placed);
      setFailure(Object.keys(placed).length > 0 ? "" : error.message);
    } finally {
      progress.release();
      setPercent(null);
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
        <DialogTitle>Attach tax invoice</DialogTitle>
        <DialogDescription>
          The invoice made in Tally for {cycle.client.name},{" "}
          {periodText(cycle.periodStart, cycle.periodEnd)}.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-1.5">
        <Label htmlFor={`${uid}-file`}>Tax invoice PDF</Label>
        <Input
          id={`${uid}-file`}
          type="file"
          accept="application/pdf,.pdf"
          disabled={pending}
          aria-invalid={errors.file ? true : undefined}
          aria-describedby={errors.file ? `${uid}-file-error` : `${uid}-file-hint`}
          onChange={(e) => {
            const next = e.target.files?.[0] ?? null;
            setFile(next);
            setErrors((prev) => ({
              ...prev,
              file: next ? (checkPdf(next) ?? undefined) : undefined,
            }));
          }}
        />
        {file && !errors.file ? (
          <p className="text-xs text-muted-foreground">
            {file.name}, {formatBytes(file.size)}, PDF
          </p>
        ) : null}
        {percent !== null ? (
          <Progress value={percent} aria-label="Upload progress" />
        ) : null}
        {errors.file ? (
          errorText("file")
        ) : (
          <p id={`${uid}-file-hint`} className="text-xs text-muted-foreground">
            PDF, up to 10 MB.
          </p>
        )}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${uid}-invoiceNumber`}>Invoice number</Label>
        <Input
          id={`${uid}-invoiceNumber`}
          value={invoiceNumber}
          maxLength={NUMBER_MAX}
          disabled={pending}
          autoComplete="off"
          aria-invalid={errors.invoiceNumber ? true : undefined}
          aria-describedby={describedBy("invoiceNumber")}
          onChange={(e) => {
            setInvoiceNumber(e.target.value);
            setErrors((prev) => ({ ...prev, invoiceNumber: undefined }));
          }}
        />
        {errorText("invoiceNumber")}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${uid}-issueDate`}>Issue date</Label>
        <DatePicker
          id={`${uid}-issueDate`}
          label="Issue date"
          value={issueDate}
          max={today}
          required
          disabled={pending}
          invalid={Boolean(errors.issueDate)}
          describedBy={describedBy("issueDate")}
          onChange={(day) => {
            setIssueDate(day);
            setErrors((prev) => ({ ...prev, issueDate: undefined }));
          }}
        />
        {errorText("issueDate")}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-subtotal`}>Amount before VAT ({cycle.currency})</Label>
          <Input
            id={`${uid}-subtotal`}
            inputMode="decimal"
            autoComplete="off"
            value={subtotal}
            disabled={pending}
            className="tabular-nums"
            aria-invalid={errors.subtotal ? true : undefined}
            aria-describedby={describedBy("subtotal")}
            onChange={(e) => {
              setSubtotal(e.target.value);
              setErrors((prev) => ({ ...prev, subtotal: undefined }));
            }}
          />
          {errorText("subtotal")}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-vatAmount`}>VAT ({cycle.currency})</Label>
          <Input
            id={`${uid}-vatAmount`}
            inputMode="decimal"
            autoComplete="off"
            value={vatAmount}
            disabled={pending}
            className="tabular-nums"
            aria-invalid={errors.vatAmount ? true : undefined}
            aria-describedby={describedBy("vatAmount")}
            onChange={(e) => {
              setVatAmount(e.target.value);
              setErrors((prev) => ({ ...prev, vatAmount: undefined }));
            }}
          />
          {errorText("vatAmount")}
        </div>
      </div>
      <div className="grid gap-1 rounded-xl bg-muted/60 px-3 py-2 text-sm">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-muted-foreground">Total</span>
          <span className="font-medium tabular-nums">
            {total ? formatMoney(total, cycle.currency) : "Not worked out yet"}
          </span>
        </div>
        {differs ? (
          <p className="text-xs text-muted-foreground">
            This is not the period&apos;s amount of{" "}
            {formatMoney(cycle.amount, cycle.currency)}. You can still save it.
          </p>
        ) : null}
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
          {pending ? "Uploading…" : "Attach tax invoice"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** "Attach tax invoice": the Tally PDF, number, date, amount before VAT and VAT. The server works out the total. */
export function AttachTaxInvoiceDialog({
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
