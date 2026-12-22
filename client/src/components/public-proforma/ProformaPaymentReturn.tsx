"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { skipToken } from "@reduxjs/toolkit/query";
import { CheckmarkCircle02Icon } from "@hugeicons/core-free-icons";
import { PublicNotice } from "@/components/public/PublicNotice";
import { Skeleton } from "@/components/ui/skeleton";
import { usePollWhileVisible } from "@/hooks/usePollWhileVisible";
import { captureProformaToken } from "@/lib/proforma-token";
import { useGetPublicProformaQuery } from "@/store/api/publicProformaApi";

const POLL_MS = 3000;
const POLL_LIMIT_MS = 60_000;

/**
 * Where Stripe sends the client back (`/p/return?result=done|cancelled`). It changes nothing and
 * never says "Paid" on its own: it asks the server every 3 seconds for up to a minute, then goes
 * back to `/p`, which shows the real state (Paid, or "being confirmed"). Without the link in this
 * browser tab (paid in another browser) it only says thanks.
 */
export function ProformaPaymentReturn() {
  const router = useRouter();
  // The link lives in this tab only (memory or session storage), so read it on the client.
  const where = useSyncExternalStore(
    () => () => {},
    () => {
      const result =
        new URLSearchParams(window.location.search).get("result") === "cancelled"
          ? "cancelled"
          : "done";
      return captureProformaToken().token ? `go:${result}` : `lost:${result}`;
    },
    () => "pending",
  );
  const hasLink = where.startsWith("go:");
  const cancelled = where.endsWith(":cancelled");

  const watching = hasLink && !cancelled;
  const { data, refetch } = useGetPublicProformaQuery(watching ? 1 : skipToken);
  const refresh = useCallback(() => void refetch(), [refetch]);
  // Paid, or not open any more (cancelled, closed): /p explains it.
  const finished =
    data !== undefined && (data.state !== "OPEN" || data.payment.state === "PAID");
  const { timedOut } = usePollWhileVisible({
    active: watching && !finished,
    intervalMs: POLL_MS,
    limitMs: POLL_LIMIT_MS,
    onTick: refresh,
  });

  const go = hasLink && (cancelled || finished || timedOut);
  useEffect(() => {
    if (go) router.replace(cancelled ? "/p?result=cancelled" : "/p");
  }, [go, cancelled, router]);

  if (where.startsWith("lost:")) {
    return (
      <PublicNotice title="Thank you" icon={CheckmarkCircle02Icon}>
        <p className="text-muted-foreground">
          {cancelled
            ? "Nothing was paid. Open the link in your email again to try again."
            : "If you paid, we will confirm it shortly. You can close this page or open the link in your email again."}
        </p>
      </PublicNotice>
    );
  }
  return (
    <div className="grid gap-4" aria-busy="true" aria-label="Checking your payment">
      <p role="status" className="text-sm text-muted-foreground">
        Checking your payment…
      </p>
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-24 w-full rounded-2xl" />
    </div>
  );
}
