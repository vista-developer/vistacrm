import { useEffect, useState } from "react";

export const PAYMENT_POLL_MS = 3000;
export const PAYMENT_POLL_LIMIT_MS = 60_000;

/**
 * After the client comes back from Stripe (`?result=done`) the page asks the server every 3
 * seconds for one minute, until it says paid. The webhook does the settling; this only watches.
 */
export function usePaymentCheck({
  returned,
  settled,
  refresh,
}: {
  /** The client came back with ?result=done. */
  returned: boolean;
  /** The server already says paid (or nothing is left to wait for). */
  settled: boolean;
  refresh: () => void;
}) {
  const [timedOut, setTimedOut] = useState(false);
  const active = returned && !settled && !timedOut;

  useEffect(() => {
    if (!returned || settled) return;
    const poll = window.setInterval(refresh, PAYMENT_POLL_MS);
    const stop = window.setTimeout(() => {
      window.clearInterval(poll);
      setTimedOut(true);
    }, PAYMENT_POLL_LIMIT_MS);
    return () => {
      window.clearInterval(poll);
      window.clearTimeout(stop);
    };
  }, [returned, settled, refresh]);

  return { checking: active, timedOut: returned && !settled && timedOut };
}
