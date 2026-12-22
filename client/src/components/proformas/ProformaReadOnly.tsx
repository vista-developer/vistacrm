"use client";

import Link from "next/link";
import { Detail, DetailList } from "@/components/common/DetailFields";
import { QuotationLinesReadOnly } from "@/components/quotations/QuotationLinesReadOnly";
import { QuotationTotals } from "@/components/quotations/QuotationTotals";
import { useInstantDay } from "@/hooks/useInstantDay";
import { FREQUENCY_LABEL } from "@/lib/catalog";
import { formatDay } from "@/lib/deals";
import { PAYMENT_METHOD_LABEL, proformaFor } from "@/lib/proformas";
import { sameVatMode } from "@/lib/quotation-draft";
import { versionLabel } from "@/lib/quotations";
import type { ProformaDetail } from "@/types";

/**
 * The proforma as it was saved or sent: the same layout as the editor without inputs, then a small
 * Status list (who created, sent, cancelled or marked it paid, and when). Every figure is the server's.
 */
export function ProformaReadOnly({ proforma }: { proforma: ProformaDetail }) {
  const dayOf = useInstantDay();
  const quotation = proforma.quotation;
  const status: { label: string; value: string }[] = [
    {
      label: "Created by",
      value: proforma.createdBy
        ? `${proforma.createdBy.name}, ${dayOf(proforma.createdAt)}`
        : `Created automatically after the client accepted online, ${dayOf(proforma.createdAt)}`,
    },
  ];
  if (proforma.sentAt) {
    status.push({
      label: "Sent",
      value: proforma.sentBy
        ? `${proforma.sentBy.name}, ${dayOf(proforma.sentAt)}, ${
            proforma.sentByEmail ? "by email" : "marked as sent"
          }`
        : `Automatically, ${dayOf(proforma.sentAt)}, ${
            proforma.sentByEmail ? "by email" : "no email sent"
          }`,
    });
  }
  if (proforma.cancelled) {
    status.push({
      label: "Cancelled",
      value: `${proforma.cancelled.by.name}, ${dayOf(proforma.cancelled.at)}`,
    });
  }
  if (proforma.paidThrough) {
    // The state tells which: PROCESSING while the payment is being confirmed, PAID after.
    status.push({
      label: "Payment",
      value: `${proforma.state === "PROCESSING" ? "Being paid" : "Paid"} through quotation ${proforma.paidThrough.number}`,
    });
  }
  if (proforma.paidByHand) {
    const paid = proforma.paidByHand;
    status.push({
      label: "Marked as paid",
      value: `${paid.by.name}, paid on ${formatDay(paid.on)} by ${PAYMENT_METHOD_LABEL[
        paid.method
      ].toLowerCase()}${paid.reference ? `, reference ${paid.reference}` : ""}`,
    });
  }

  return (
    <div className="grid min-w-0 gap-8">
      <DetailList title="Details">
        <Detail label="For">{proformaFor(proforma)}</Detail>
        <Detail label="Due date">
          <time dateTime={proforma.dueOn}>{formatDay(proforma.dueOn)}</time>
        </Detail>
        <Detail label="Currency">{proforma.currency}</Detail>
        <Detail label="Billing period">
          {FREQUENCY_LABEL[proforma.billingInterval]}
        </Detail>
        <Detail label="Attention">{proforma.attentionName}</Detail>
        <Detail label="Quotation">
          {quotation ? (
            quotation.canOpen ? (
              <Link
                href={`/quotations/${quotation.id}`}
                className="underline underline-offset-4"
              >
                {versionLabel(quotation.number, quotation.version)}
              </Link>
            ) : (
              versionLabel(quotation.number, quotation.version)
            )
          ) : null}
        </Detail>
      </DetailList>

      <QuotationLinesReadOnly
        lines={proforma.items}
        currency={proforma.currency}
        label="Proforma lines"
      />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-label="Note" className="grid content-start gap-1.5">
          <h3 className="text-sm font-medium">Note</h3>
          {proforma.note ? (
            <p className="text-sm whitespace-pre-line">{proforma.note}</p>
          ) : (
            <p className="text-sm text-muted-foreground">No note</p>
          )}
        </section>
        <QuotationTotals
          totals={proforma.totals}
          currency={proforma.currency}
          interval={proforma.billingInterval}
          showDiscounts={sameVatMode(proforma.items)}
          showPeriod={false}
        />
      </div>

      <section aria-label="Status" className="grid gap-3">
        <h3 className="text-sm font-medium">Status</h3>
        <dl className="grid gap-3 sm:grid-cols-2">
          {status.map((row) => (
            <Detail key={row.label} label={row.label}>
              <span className="break-words whitespace-pre-line">{row.value}</span>
            </Detail>
          ))}
        </dl>
      </section>
    </div>
  );
}
