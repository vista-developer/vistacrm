"use client";

import { useEffect, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  CheckmarkCircle02Icon,
  Clock01Icon,
  CreditCardIcon,
  InformationCircleIcon,
} from "@hugeicons/core-free-icons";
import { SellerContact } from "@/components/public-quotation/SellerContact";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { isApiError } from "@/lib/api-error";
import { formatMoneyExact } from "@/lib/money";
import { FIRST_PERIOD_WORDS, isHttpsUrl } from "@/lib/payments";
import { formatInstantDateTime, publicErrorMessage } from "@/lib/public-quotation";
import { useStartPublicCheckoutMutation } from "@/store/api/publicQuotationApi";
import type { PublicQuotationShown } from "@/types";

/**
 * The payment step after the client accepted. The server decides the state: the button only
 * starts a Stripe Checkout and sends the browser there; it never says "paid" itself. `result`
 * comes from the return page: while "done" is being checked we say so, and "cancelled" says that
 * nothing was paid.
 */
export function PayPanel({
  quotation,
  result,
  checking,
  checkTimedOut,
  onRefresh,
}: {
  quotation: PublicQuotationShown;
  result: "done" | "cancelled" | null;
  /** The page is polling for the payment after the client came back. */
  checking: boolean;
  checkTimedOut: boolean;
  onRefresh: () => void;
}) {
  const { payment } = quotation;
  const [start, { isLoading }] = useStartPublicCheckoutMutation();
  const [leaving, setLeaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  // Back button after Stripe: the browser may restore this page as it was, still "opening".
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setLeaving(false);
      onRefresh();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, [onRefresh]);

  if (payment.state === "OFF" || payment.state === "AFTER_ACCEPT") return null;

  const amount = formatMoneyExact(quotation.total, quotation.currency);
  const period = FIRST_PERIOD_WORDS[quotation.billingInterval];

  async function pay() {
    setFailure(null);
    try {
      const { url } = await start().unwrap();
      if (!isHttpsUrl(url)) {
        setFailure("The payment page could not be opened. Try again in a minute.");
        return;
      }
      setLeaving(true);
      window.location.assign(url);
    } catch (error) {
      setFailure(
        isApiError(error)
          ? publicErrorMessage(error)
          : "The payment page could not be opened. Try again in a minute.",
      );
    }
  }

  const heading =
    payment.state === "PAID"
      ? "Payment received"
      : payment.state === "PROCESSING"
        ? "Payment being confirmed"
        : "Pay online";

  return (
    <section
      id="pay"
      aria-labelledby="pay-heading"
      className="grid scroll-mt-4 gap-4 rounded-2xl bg-card p-5 text-card-foreground ring-1 ring-foreground/10 sm:p-6"
    >
      <h2 id="pay-heading" className="text-lg font-semibold">
        {heading}
      </h2>

      {payment.testMode ? (
        <Alert role="status">
          <HugeiconsIcon icon={InformationCircleIcon} strokeWidth={2} aria-hidden />
          <AlertDescription>Test payment. No money is taken.</AlertDescription>
        </Alert>
      ) : null}

      {payment.state === "PAID" ? (
        <p role="status" className="flex items-center gap-2 text-sm">
          <HugeiconsIcon
            icon={CheckmarkCircle02Icon}
            strokeWidth={2}
            aria-hidden
            className="size-5 shrink-0 text-stage-won"
          />
          {payment.paidAt
            ? `Paid on ${formatInstantDateTime(payment.paidAt)}. Thank you.`
            : "Paid. Thank you."}
        </p>
      ) : payment.state === "PROCESSING" ? (
        <p role="status" className="flex items-center gap-2 text-sm">
          <HugeiconsIcon
            icon={Clock01Icon}
            strokeWidth={2}
            aria-hidden
            className="size-5 shrink-0 text-muted-foreground"
          />
          Your payment is being confirmed. This can take a few minutes.
        </p>
      ) : (
        <div className="grid gap-3">
          {result === "cancelled" ? (
            <p role="status" className="text-sm">
              Nothing was paid. You can try again.
            </p>
          ) : null}
          {checking ? (
            <p role="status" className="text-sm">
              Checking your payment…
            </p>
          ) : null}
          {checkTimedOut ? (
            <p role="status" className="text-sm">
              This can take a few minutes. You can close this page.
            </p>
          ) : null}
          <p className="text-sm text-muted-foreground">
            You pay on Stripe&apos;s secure page. We never see your card details.
          </p>
          <Button
            type="button"
            size="lg"
            className="h-auto min-h-10 w-full whitespace-normal sm:w-fit"
            disabled={isLoading || leaving || checking}
            onClick={() => void pay()}
          >
            <HugeiconsIcon icon={CreditCardIcon} strokeWidth={2} data-icon="inline-start" />
            {isLoading || leaving
              ? "Opening the payment page…"
              : `Pay ${amount}${period ? ` ${period}` : ""}`}
          </Button>
          <div aria-live="polite">
            {failure ? (
              <Alert variant="destructive">
                <AlertDescription>{failure}</AlertDescription>
              </Alert>
            ) : null}
          </div>
          <div className="grid gap-1 text-sm text-muted-foreground">
            <p>Prefer a bank transfer? Contact {quotation.seller.name}.</p>
            <SellerContact seller={quotation.seller} />
          </div>
        </div>
      )}
    </section>
  );
}
