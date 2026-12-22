"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import {
  Download01Icon,
  MoreHorizontalIcon,
} from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { usePermission } from "@/hooks/usePermission";
import { paymentSourceText } from "@/lib/billing";
import { shortDay } from "@/lib/engagements";
import { formatMoney } from "@/lib/money";
import { PAYMENT_METHOD_LABEL } from "@/lib/proformas";
import { cn } from "@/lib/utils";
import type { PaymentView } from "@/types";

/**
 * One payment on a period: day, amount, how, reference, where it came from, a Test label for Stripe
 * test payments, the proof download and Remove (not for card payments). A removed payment is
 * crossed out with its reason, never hidden.
 */
export function PaymentRow({
  payment,
  canRemove,
  downloading,
  onRemove,
  onDownloadProof,
}: {
  payment: PaymentView;
  /** BILLING delete, from the period's actions. */
  canRemove: boolean;
  downloading: boolean;
  onRemove: (payment: PaymentView) => void;
  onDownloadProof: (payment: PaymentView) => void;
}) {
  const removed = payment.voided !== null;
  // Removing a paid mark also clears it on the proforma, which needs two more rights.
  const canCreate = usePermission("BILLING", "create");
  const canSeeProformas = usePermission("PROFORMAS", "view");
  const markOk =
    payment.source !== "PROFORMA_MARK" || (canCreate && canSeeProformas);
  const removable =
    canRemove && !removed && payment.source !== "ONLINE" && markOk;
  const hasMenu = removable;
  return (
    <li className="grid gap-1 py-2">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p
            className={cn(
              "flex flex-wrap items-center gap-x-2 gap-y-1 font-medium tabular-nums",
              removed && "text-muted-foreground line-through",
            )}
          >
            <span>{formatMoney(payment.amount, payment.currency)}</span>
            <time dateTime={payment.paidOn} className="font-normal">
              {shortDay(payment.paidOn)}
            </time>
          </p>
          <p
            className={cn(
              "text-xs text-muted-foreground",
              removed && "line-through",
            )}
          >
            {PAYMENT_METHOD_LABEL[payment.method]}
            {payment.reference ? ` · ${payment.reference}` : ""} ·{" "}
            {paymentSourceText(payment)}
          </p>
          {payment.note ? (
            <p className="text-xs wrap-anywhere text-muted-foreground">
              {payment.note}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {payment.testMode ? <Badge variant="outline">Test</Badge> : null}
          {removed ? <Badge variant="secondary">Removed</Badge> : null}
          {payment.hasProof ? (
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label={`Download proof for ${formatMoney(payment.amount, payment.currency)}`}
              disabled={downloading}
              onClick={() => onDownloadProof(payment)}
            >
              <HugeiconsIcon icon={Download01Icon} strokeWidth={2} aria-hidden />
            </Button>
          ) : null}
          {hasMenu ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Actions for the payment of ${formatMoney(payment.amount, payment.currency)}`}
                  />
                }
              >
                <HugeiconsIcon
                  icon={MoreHorizontalIcon}
                  strokeWidth={2}
                  aria-hidden
                />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => onRemove(payment)}
                >
                  Remove payment
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>
      {payment.voided ? (
        <p className="text-xs wrap-anywhere text-muted-foreground">
          Removed by {payment.voided.by.name} on {shortDay(payment.voided.on.slice(0, 10))}:{" "}
          {payment.voided.reason}
        </p>
      ) : null}
    </li>
  );
}
