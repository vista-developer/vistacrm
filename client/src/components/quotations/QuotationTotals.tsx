import { formatMoneyExact, formatRate } from "@/lib/money";
import { periodWords } from "@/lib/quotations";
import { cn } from "@/lib/utils";
import type { BillingInterval, QuotationTotals as Totals } from "@/types";

/**
 * Subtotal (net), discounts, VAT and the total of a quotation, right-aligned with tabular digits.
 * Every figure is the string the server sent; nothing is added or rounded here. The discount
 * total shows only when `showDiscounts` (every line has the same VAT option) and it is not zero.
 * While new figures are being worked out the last ones stay at reduced opacity; the block is a
 * polite live region.
 */
export function QuotationTotals({
  totals,
  currency,
  interval,
  showDiscounts,
  pending = false,
  failed = false,
  incomplete = false,
  showPeriod = true,
  className,
}: {
  totals: Totals | undefined;
  currency: string;
  interval: BillingInterval;
  showDiscounts: boolean;
  pending?: boolean;
  failed?: boolean;
  /** A line is missing a price or has a bad quantity, so nothing can be worked out yet. */
  incomplete?: boolean;
  /** The "per month" line under the total. A proforma says what it is for elsewhere, so it turns it off. */
  showPeriod?: boolean;
  className?: string;
}) {
  const period = showPeriod ? periodWords(interval) : null;
  const money = (amount: string) => formatMoneyExact(amount, currency);
  // A string test for "not zero": the discount row stays out when nothing was discounted.
  const hasDiscount = totals ? /[1-9]/.test(totals.discountTotal) : false;
  return (
    <section
      aria-label="Totals"
      aria-live="polite"
      aria-busy={pending}
      className={cn("grid content-start gap-2 text-sm", className)}
    >
      {totals ? (
        <dl
          className={cn(
            "grid gap-2 transition-opacity motion-reduce:transition-none",
            (pending || incomplete) && "opacity-60",
          )}
        >
          <div className="flex items-baseline justify-between gap-6">
            <dt className="text-muted-foreground">Subtotal</dt>
            <dd className="tabular-nums">{money(totals.subtotal)}</dd>
          </div>
          {showDiscounts && hasDiscount ? (
            <div className="flex items-baseline justify-between gap-6">
              <dt className="text-muted-foreground">Discounts</dt>
              <dd className="tabular-nums">{money(totals.discountTotal)}</dd>
            </div>
          ) : null}
          <div className="flex items-baseline justify-between gap-6">
            <dt className="text-muted-foreground">
              VAT {formatRate(totals.vatRate)}%
            </dt>
            <dd className="tabular-nums">{money(totals.vatAmount)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-6 border-t border-border/60 pt-2">
            <dt className="font-medium">Total</dt>
            <dd className="text-2xl font-semibold tabular-nums">
              {money(totals.total)}
            </dd>
          </div>
          {period ? (
            <div className="text-end text-xs text-muted-foreground">
              {period}
            </div>
          ) : null}
        </dl>
      ) : (
        <p className="text-muted-foreground">
          {incomplete
            ? "Enter a quantity and a price on every line to see the totals."
            : pending
              ? "Working out the totals…"
              : "No totals yet."}
        </p>
      )}
      {failed ? (
        <p role="status" className="text-xs text-muted-foreground">
          Totals could not be worked out. You can still save.
        </p>
      ) : null}
      {incomplete && totals ? (
        <p className="text-xs text-muted-foreground">
          These figures are from before your last change. Enter a quantity and a
          price on every line to update them.
        </p>
      ) : null}
    </section>
  );
}
