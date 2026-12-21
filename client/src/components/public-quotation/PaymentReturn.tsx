"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { CheckmarkCircle02Icon } from "@hugeicons/core-free-icons";
import { PublicNotice } from "@/components/public-quotation/PublicNotice";
import { Skeleton } from "@/components/ui/skeleton";
import { captureQuotationToken } from "@/lib/quotation-token";

/**
 * Where Stripe sends the client back (`/q/return?result=done|cancelled`). It changes nothing and
 * never says "Paid": with the link still in this browser's tab it goes on to `/q`, which asks the
 * server. Without it (paid in another browser) it only says thanks.
 */
export function PaymentReturn() {
  const router = useRouter();
  // The link lives in this tab only (memory or session storage), so read it on the client.
  const where = useSyncExternalStore(
    () => () => {},
    () => {
      const result =
        new URLSearchParams(window.location.search).get("result") === "cancelled"
          ? "cancelled"
          : "done";
      return captureQuotationToken().token ? `go:${result}` : `lost:${result}`;
    },
    () => "pending",
  );

  useEffect(() => {
    if (where.startsWith("go:")) router.replace(`/q?result=${where.slice(3)}`);
  }, [where, router]);

  const lost = where.startsWith("lost:") ? where.slice(5) : null;
  if (!lost) {
    return (
      <div className="grid gap-4" aria-busy="true" aria-label="Checking your payment">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-24 w-full rounded-2xl" />
      </div>
    );
  }
  return (
    <PublicNotice title="Thank you" icon={CheckmarkCircle02Icon}>
      <p className="text-muted-foreground">
        {lost === "cancelled"
          ? "Nothing was paid. Open the link in your email again to try again."
          : "If you paid, we will confirm it shortly. You can close this page or open the link in your email again."}
      </p>
    </PublicNotice>
  );
}
