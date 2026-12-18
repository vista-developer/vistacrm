import { formatMoneyExact, formatRate } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { VatSplit } from "@/types";

/**
 * "Net AED 476.19 · VAT 5% AED 23.81 · Total AED 500.00", from the server's split. Nothing is
 * worked out here. `pending`: a new figure is being worked out, so the last line stays, dimmed.
 * `failed`: the preview could not be loaded (saving still works; the server works it out).
 * Nothing is shown while there is no split and no failure (empty or invalid amount).
 */
export function VatSplitLine({
  split,
  rate,
  currency,
  pending,
  failed,
  live = true,
  className,
}: {
  split: VatSplit | undefined;
  rate: string | null;
  currency: string;
  pending?: boolean;
  failed?: boolean;
  /** False for a figure that does not change while it is shown. */
  live?: boolean;
  className?: string;
}) {
  return (
    <p
      aria-live={live ? "polite" : undefined}
      className={cn(
        "min-h-4 text-xs text-muted-foreground tabular-nums motion-safe:transition-opacity",
        pending && "opacity-60",
        className,
      )}
    >
      {split ? (
        <>
          Net {formatMoneyExact(split.net, currency)} · VAT{" "}
          {rate ? `${formatRate(rate)}% ` : ""}
          {formatMoneyExact(split.vat, currency)} · Total{" "}
          {formatMoneyExact(split.total, currency)}
        </>
      ) : failed ? (
        "VAT could not be worked out"
      ) : null}
    </p>
  );
}
