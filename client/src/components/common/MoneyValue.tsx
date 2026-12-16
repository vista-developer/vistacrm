import { formatMoney, PERIOD_SPOKEN, PERIOD_SUFFIX } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { BillingInterval } from "@/types";

/**
 * A price: `AED 1,000/m`. The currency code is always shown. The period suffix is hidden from
 * screen readers, which hear "per month" instead; one-time work has no suffix. `amount` is the
 * decimal string from the API and is never turned into a number. Right-aligned in tables by the
 * caller (`text-end`); digits are tabular.
 */
export function MoneyValue({
  amount,
  currency,
  interval,
  empty = "No value yet",
  className,
}: {
  amount: string | null;
  currency: string;
  interval: BillingInterval;
  /** Shown when the deal has no value. */
  empty?: string;
  className?: string;
}) {
  if (amount === null) {
    return <span className={cn("text-muted-foreground", className)}>{empty}</span>;
  }
  const suffix = PERIOD_SUFFIX[interval];
  const spoken = PERIOD_SPOKEN[interval];
  return (
    <span className={cn("whitespace-nowrap tabular-nums", className)}>
      {formatMoney(amount, currency)}
      {suffix ? (
        <>
          <span aria-hidden="true">{suffix}</span>
          <span className="sr-only"> {spoken}</span>
        </>
      ) : null}
    </span>
  );
}
