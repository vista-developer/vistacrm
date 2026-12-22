"use client";

import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  AlertCircleIcon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Copy01Icon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import { formatMoneyExact } from "@/lib/money";
import {
  isUnpaidAttempt,
  paymentIssueText,
  PAYMENT_STATUS_LABEL,
  type PaymentDocumentWord,
} from "@/lib/payments";
import { fullDateTime } from "@/lib/relative-time";
import type { DocumentPayment, QuotationPaymentStatus } from "@/types";

const STATUS_ICON: Record<QuotationPaymentStatus, typeof Clock01Icon> = {
  OPEN: Clock01Icon,
  PROCESSING: Clock01Icon,
  PAID: CheckmarkCircle02Icon,
  FAILED: CancelCircleIcon,
  EXPIRED: Clock01Icon,
};

async function copyReference(reference: string) {
  try {
    await navigator.clipboard.writeText(reference);
    toast.success("Reference copied");
  } catch {
    toast.error("Could not copy the reference. Allow clipboard access and try again.");
  }
}

function PaymentRow({
  payment,
  word,
}: {
  payment: DocumentPayment;
  word: PaymentDocumentWord;
}) {
  const zone = useCompanyTimeZone();
  const at = payment.paidAt ?? payment.createdAt;
  // The amount received can differ from the quoted one (an issue); show what actually arrived.
  const received =
    payment.status === "PAID" && payment.receivedAmount && payment.receivedCurrency
      ? formatMoneyExact(payment.receivedAmount, payment.receivedCurrency)
      : formatMoneyExact(payment.amount, payment.currency);
  return (
    <li className="grid gap-2 py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <HugeiconsIcon
            icon={STATUS_ICON[payment.status]}
            strokeWidth={2}
            aria-hidden
            className="size-4"
          />
          {PAYMENT_STATUS_LABEL[payment.status]}
        </span>
        <span className="font-medium tabular-nums">{received}</span>
        <time dateTime={at} className="text-muted-foreground">
          {fullDateTime(at, zone)}
        </time>
        {payment.testMode ? <Badge variant="outline">Test</Badge> : null}
        {payment.reference ? (
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <span className="break-all">{payment.reference}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Copy payment reference"
              onClick={() => void copyReference(payment.reference ?? "")}
            >
              <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} />
            </Button>
          </span>
        ) : null}
      </div>
      {payment.issue ? (
        <Alert variant="destructive">
          <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} aria-hidden />
          <AlertDescription>{paymentIssueText(payment.issue, word)}</AlertDescription>
        </Alert>
      ) : null}
    </li>
  );
}

/**
 * The payment attempts on a quotation or a proforma, newest first. Attempts that never took money
 * sit behind a button. Refunds are made at Stripe and are not tracked here.
 */
export function OnlinePaymentList({
  payments,
  word = "quotation",
}: {
  payments: DocumentPayment[];
  /** The document the payments belong to, for the wording of an issue. */
  word?: PaymentDocumentWord;
}) {
  const [showEarlier, setShowEarlier] = useState(false);
  if (payments.length === 0) return null;
  const main = payments.filter((p) => !isUnpaidAttempt(p.status));
  const earlier = payments.filter((p) => isUnpaidAttempt(p.status));
  return (
    <div className="grid gap-1">
      {main.length > 0 ? (
        <ul aria-label="Online payments" className="divide-y divide-border/60">
          {main.map((payment) => (
            <PaymentRow key={payment.id} payment={payment} word={word} />
          ))}
        </ul>
      ) : null}
      {earlier.length > 0 ? (
        <>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-fit"
            aria-expanded={showEarlier}
            onClick={() => setShowEarlier((on) => !on)}
          >
            {showEarlier
              ? "Hide earlier attempts"
              : `Show earlier attempts (${earlier.length})`}
          </Button>
          {showEarlier ? (
            <ul aria-label="Earlier payment attempts" className="divide-y divide-border/60">
              {earlier.map((payment) => (
                <PaymentRow key={payment.id} payment={payment} word={word} />
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
      {main.some((p) => p.status === "PAID") ? (
        <p className="text-xs text-muted-foreground">
          Refunds are made in the Stripe dashboard and don&apos;t show here.
        </p>
      ) : null}
    </div>
  );
}
