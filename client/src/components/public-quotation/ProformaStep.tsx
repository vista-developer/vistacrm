"use client";

import { useEffect, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  CheckmarkCircle02Icon,
  Clock01Icon,
  CreditCardIcon,
  Loading03Icon,
} from "@hugeicons/core-free-icons";
import { SellerContact } from "@/components/public/SellerContact";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { usePollWhileVisible } from "@/hooks/usePollWhileVisible";
import { isApiError } from "@/lib/api-error";
import { ownProformaAddress } from "@/lib/proforma-link";
import { formatCalendarDay, publicErrorMessage } from "@/lib/public-quotation";
import { useAppDispatch } from "@/store";
import { publicQuotationApi } from "@/store/api/publicQuotationApi";
import type { PublicNextStep, PublicSeller } from "@/types";

const PREPARE_POLL_MS = 3000;
const PREPARE_POLL_LIMIT_MS = 60_000;
const OPEN_FAILED = "The page could not be opened. Try again in a minute.";

/**
 * The next step after the client accepted, inside the "accepted" banner: the proforma invoice is
 * being prepared, ready to pay (or to read the bank details), being confirmed, or paid. The server
 * decides the state. The button asks for the address of the proforma's page only on the click,
 * checks that it is this site's own `/p`, and goes there; the address (it holds a token) is never
 * stored, shown or logged.
 */
export function ProformaStep({
  step,
  seller,
  onRefresh,
}: {
  step: PublicNextStep;
  seller: PublicSeller;
  onRefresh: () => void;
}) {
  const dispatch = useAppDispatch();
  const [opening, setOpening] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const preparing = step.state === "PREPARING";
  const { timedOut, restart } = usePollWhileVisible({
    active: preparing,
    intervalMs: PREPARE_POLL_MS,
    limitMs: PREPARE_POLL_LIMIT_MS,
    onTick: onRefresh,
  });

  // Back button after the proforma page: the browser may restore this page as it was, still "opening".
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setLeaving(false);
      onRefresh();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, [onRefresh]);

  async function open() {
    if (opening || leaving) return;
    setFailure(null);
    setOpening(true);
    try {
      // `track: false` keeps the answer, which holds a token, out of the store.
      const { url } = await dispatch(
        publicQuotationApi.endpoints.openPublicProforma.initiate(undefined, {
          track: false,
        }),
      ).unwrap();
      const address = ownProformaAddress(url);
      if (!address) {
        setFailure(OPEN_FAILED);
        return;
      }
      setLeaving(true);
      window.location.assign(address);
    } catch (error) {
      setFailure(isApiError(error) ? publicErrorMessage(error) : OPEN_FAILED);
    } finally {
      setOpening(false);
    }
  }

  if (step.state === "NONE" || step.state === "AFTER_ACCEPT") return null;

  return (
    <div className="grid gap-3" aria-live="polite">
      {step.state === "PREPARING" ? (
        timedOut ? (
          <div className="grid justify-items-start gap-2">
            <p className="text-sm">
              This takes a little longer. We will send it to you by email.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                restart();
                onRefresh();
              }}
            >
              Check again
            </Button>
          </div>
        ) : (
          <p role="status" className="flex items-center gap-2 text-sm">
            <HugeiconsIcon
              icon={Loading03Icon}
              strokeWidth={2}
              aria-hidden
              className="size-5 shrink-0 animate-spin text-muted-foreground"
            />
            Your proforma invoice is being prepared.
          </p>
        )
      ) : step.state === "READY" ? (
        <div className="grid justify-items-start gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium tabular-nums">
              Proforma invoice {step.number}
            </span>
            <span className="text-muted-foreground">
              due {formatCalendarDay(step.dueOn)}
            </span>
            {step.testMode ? <Badge variant="outline">Test mode</Badge> : null}
          </div>
          <Button
            type="button"
            size="lg"
            className="h-auto min-h-11 w-full whitespace-normal sm:w-fit"
            disabled={opening || leaving}
            onClick={() => void open()}
          >
            {step.canPayOnline ? (
              <HugeiconsIcon icon={CreditCardIcon} strokeWidth={2} data-icon="inline-start" />
            ) : null}
            {opening || leaving
              ? "Opening…"
              : step.canPayOnline
                ? "Pay now"
                : "View payment details"}
          </Button>
          {failure ? (
            <Alert variant="destructive">
              <AlertDescription>{failure}</AlertDescription>
            </Alert>
          ) : null}
        </div>
      ) : step.state === "CONTACT" ? (
        <div className="grid gap-2">
          <p className="text-sm">We will send you the payment details.</p>
          <SellerContact seller={seller} />
        </div>
      ) : step.state === "PROCESSING" ? (
        <p role="status" className="flex items-center gap-2 text-sm">
          <HugeiconsIcon
            icon={Clock01Icon}
            strokeWidth={2}
            aria-hidden
            className="size-5 shrink-0 text-muted-foreground"
          />
          Your payment is being confirmed.
          {step.testMode ? <Badge variant="outline">Test</Badge> : null}
        </p>
      ) : (
        <p role="status" className="flex items-center gap-2 text-sm">
          <HugeiconsIcon
            icon={CheckmarkCircle02Icon}
            strokeWidth={2}
            aria-hidden
            className="size-5 shrink-0 text-stage-won"
          />
          {step.paidOn ? `Paid on ${formatCalendarDay(step.paidOn)}. Thank you.` : "Paid. Thank you."}
          {step.testMode ? <Badge variant="outline">Test</Badge> : null}
        </p>
      )}
    </div>
  );
}
