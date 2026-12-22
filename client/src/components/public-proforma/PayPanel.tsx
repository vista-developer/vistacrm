"use client";

import { useEffect, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  CheckmarkCircle02Icon,
  Clock01Icon,
  CreditCardIcon,
} from "@hugeicons/core-free-icons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { isApiError } from "@/lib/api-error";
import { formatMoneyExact } from "@/lib/money";
import { isHttpsUrl } from "@/lib/payments";
import { formatCalendarDay, publicErrorMessage } from "@/lib/public-quotation";
import { useAppDispatch } from "@/store";
import { publicProformaApi } from "@/store/api/publicProformaApi";
import type { PublicProformaOpen } from "@/types";

const OPEN_FAILED = "The payment page could not be opened. Try again in a minute.";

/**
 * The payment step of `/p`. The server decides the state: the button only starts a Stripe Checkout
 * and sends the browser there; it never says "paid" itself. `OFF` shows nothing here (the bank
 * details take its place). `cancelled` comes from the return page after a Stripe page was left.
 */
export function PayPanel({
  proforma,
  cancelled,
  onRefresh,
}: {
  proforma: PublicProformaOpen;
  cancelled: boolean;
  onRefresh: () => void;
}) {
  const dispatch = useAppDispatch();
  const { payment } = proforma;
  const [starting, setStarting] = useState(false);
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

  if (payment.state === "OFF") return null;

  const amount = formatMoneyExact(proforma.total, proforma.currency);

  async function pay() {
    if (starting || leaving) return;
    setFailure(null);
    setStarting(true);
    try {
      // `track: false` keeps the answer out of the store.
      const { url } = await dispatch(
        publicProformaApi.endpoints.startPublicProformaCheckout.initiate(
          undefined,
          { track: false },
        ),
      ).unwrap();
      if (!isHttpsUrl(url)) {
        setFailure(OPEN_FAILED);
        return;
      }
      setLeaving(true);
      window.location.assign(url);
    } catch (error) {
      setFailure(isApiError(error) ? publicErrorMessage(error) : OPEN_FAILED);
    } finally {
      setStarting(false);
    }
  }

  return (
    <section
      id="pay"
      aria-label="Payment"
      className="grid scroll-mt-4 gap-3 rounded-2xl bg-card p-5 text-card-foreground ring-1 ring-foreground/10 sm:p-6"
    >
      {payment.state === "PAID" ? (
        <p role="status" className="flex items-center gap-2">
          <HugeiconsIcon
            icon={CheckmarkCircle02Icon}
            strokeWidth={2}
            aria-hidden
            className="size-5 shrink-0 text-stage-won"
          />
          <span className="font-medium">
            {payment.paidOn
              ? `Paid on ${formatCalendarDay(payment.paidOn)}. Thank you.`
              : "Paid. Thank you."}
          </span>
          {payment.testMode ? <Badge variant="outline">Test</Badge> : null}
        </p>
      ) : payment.state === "PROCESSING" ? (
        <p role="status" className="flex items-start gap-2">
          <HugeiconsIcon
            icon={Clock01Icon}
            strokeWidth={2}
            aria-hidden
            className="mt-0.5 size-5 shrink-0 text-muted-foreground"
          />
          <span className="font-medium">
            Your payment is being confirmed. You can close this page.
          </span>
        </p>
      ) : (
        <div className="grid gap-3">
          {cancelled ? (
            <p role="status" className="text-sm">
              Nothing was paid. You can try again.
            </p>
          ) : null}
          {payment.testMode ? (
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <Badge variant="outline">Test mode</Badge>
              No money is taken.
            </div>
          ) : null}
          <Button
            type="button"
            size="lg"
            className="h-auto min-h-11 w-full whitespace-normal"
            disabled={starting || leaving}
            onClick={() => void pay()}
          >
            <HugeiconsIcon icon={CreditCardIcon} strokeWidth={2} data-icon="inline-start" />
            {starting || leaving ? "Opening the payment page…" : `Pay ${amount}`}
          </Button>
          <p className="text-sm text-muted-foreground">
            You pay on a secure Stripe page. We never see your card details.
          </p>
          <div aria-live="polite">
            {failure ? (
              <Alert variant="destructive">
                <AlertDescription>{failure}</AlertDescription>
              </Alert>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}
