"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AttachPaymentDialog } from "@/components/billing/AttachPaymentDialog";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { WAITING_REASON_TEXT } from "@/lib/billing";
import { shortDay } from "@/lib/engagements";
import { formatMoney } from "@/lib/money";
import { useListWaitingPaymentsQuery } from "@/store/api/billingApi";
import type { WaitingPayment } from "@/types";

/**
 * "2 payments are not on a period yet": each with its deal, amount and the reason in words. A
 * payment that does not fit can be attached to a period (BILLING edit). Nothing when none wait.
 */
export function WaitingPaymentsAlert() {
  const { data } = useListWaitingPaymentsQuery({ limit: 25 });
  const attach = useExitableDialog<WaitingPayment>();
  const { hide } = attach;
  useEffect(() => hide, [hide]);

  if (!data || data.items.length === 0) return null;
  const count = data.total;
  return (
    <div className="border-b border-border/60 px-4 py-3 lg:px-6">
      <Alert>
        <AlertTitle>
          {count === 1
            ? "1 payment is not on a period yet"
            : `${count} payments are not on a period yet`}
        </AlertTitle>
        <AlertDescription>
          <ul className="mt-1 grid gap-2">
            {data.items.map((payment) => (
              <li
                key={payment.id}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"
              >
                <span className="grid min-w-0 gap-0.5">
                  <span className="wrap-anywhere">
                    <span className="font-medium tabular-nums">
                      {formatMoney(payment.amount, payment.currency)}
                    </span>{" "}
                    on {shortDay(payment.paidOn)} for{" "}
                    <Link
                      href={`/deals/${payment.deal.id}`}
                      className="underline underline-offset-4"
                    >
                      {payment.deal.title}
                    </Link>
                  </span>
                  <span className="text-xs">
                    {WAITING_REASON_TEXT[payment.reason]}
                  </span>
                </span>
                {payment.reason === "DOES_NOT_FIT" ? (
                  <PermissionGate module="BILLING" action="edit">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => attach.show(payment)}
                    >
                      Attach
                    </Button>
                  </PermissionGate>
                ) : null}
              </li>
            ))}
          </ul>
        </AlertDescription>
      </Alert>
      <AttachPaymentDialog
        open={attach.open}
        session={attach.session}
        payment={attach.value}
        onClose={attach.hide}
        onExited={attach.clear}
      />
    </div>
  );
}
