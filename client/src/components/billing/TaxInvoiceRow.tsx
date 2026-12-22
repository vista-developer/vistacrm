"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { Download01Icon, Mail01Icon } from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/attachments";
import { shortDay } from "@/lib/engagements";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { BillingCycleDetail, TaxInvoiceView } from "@/types";

/**
 * One tax invoice on a period: number, date, total, "Emailed on", Download, Email and Remove. A
 * removed one is crossed out with its reason. A total that differs from the period is a note only.
 */
export function TaxInvoiceRow({
  invoice,
  actions,
  downloading,
  onDownload,
  onEmail,
  onRemove,
}: {
  invoice: TaxInvoiceView;
  actions: Pick<BillingCycleDetail["actions"], "sendTaxInvoice" | "voidItems">;
  downloading: boolean;
  onDownload: (invoice: TaxInvoiceView) => void;
  onEmail: (invoice: TaxInvoiceView) => void;
  onRemove: (invoice: TaxInvoiceView) => void;
}) {
  const removed = invoice.voided !== null;
  return (
    <li className="grid gap-1.5 py-2">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <p
            className={cn(
              "flex flex-wrap items-center gap-x-2 gap-y-1 font-medium",
              removed && "text-muted-foreground line-through",
            )}
          >
            <span className="tabular-nums">{invoice.invoiceNumber}</span>
            <span className="font-normal tabular-nums">
              {formatMoney(invoice.total, invoice.currency)}
            </span>
          </p>
          <p
            className={cn(
              "text-xs text-muted-foreground",
              removed && "line-through",
            )}
          >
            Issued {shortDay(invoice.issueDate)} · {formatMoney(invoice.subtotal, invoice.currency)}{" "}
            + {formatMoney(invoice.vatAmount, invoice.currency)} VAT ·{" "}
            {formatBytes(invoice.size)}
          </p>
          {invoice.sentAt ? (
            <p className="text-xs text-muted-foreground">
              Emailed on {shortDay(invoice.sentAt.slice(0, 10))}
            </p>
          ) : null}
          {invoice.differsFromPeriod && !removed ? (
            <p className="text-xs text-muted-foreground">
              The total is not the period&apos;s amount.
            </p>
          ) : null}
        </div>
        {removed ? (
          <Badge variant="secondary">Removed</Badge>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={downloading}
              onClick={() => onDownload(invoice)}
            >
              <HugeiconsIcon
                icon={Download01Icon}
                strokeWidth={2}
                data-icon="inline-start"
              />
              Download
            </Button>
            {actions.sendTaxInvoice ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onEmail(invoice)}
              >
                <HugeiconsIcon
                  icon={Mail01Icon}
                  strokeWidth={2}
                  data-icon="inline-start"
                />
                Email
              </Button>
            ) : null}
            {actions.voidItems ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onRemove(invoice)}
              >
                Remove
              </Button>
            ) : null}
          </div>
        )}
      </div>
      {invoice.voided ? (
        <p className="text-xs wrap-anywhere text-muted-foreground">
          Removed by {invoice.voided.by.name} on {shortDay(invoice.voided.on.slice(0, 10))}:{" "}
          {invoice.voided.reason}
        </p>
      ) : null}
    </li>
  );
}
