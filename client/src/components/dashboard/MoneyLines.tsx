import { MoneyValue } from "@/components/common/MoneyValue";
import { LATE_TEXT_CLASS } from "@/lib/dashboard";
import { formatMoney, PERIOD_SPOKEN } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { BillingInterval } from "@/types";

export type MoneyLine = {
  key: string;
  currency: string;
  /** The decimal string exactly as the server sent it. */
  amount: string;
  interval?: BillingInterval;
  /** This line is behind (shown in the overdue colour; the label next to it says so in words). */
  late?: boolean;
};

/**
 * One line per currency (and per billing interval), exactly as the server sent them. Amounts in
 * different currencies are never added together. Lines beyond `maxLines` collapse to "+N more";
 * every hidden line stays in the text for screen readers, and the list behind the figure shows
 * them. `large` is the stat card size.
 */
export function MoneyLines({
  lines,
  emptyText,
  showOneTime = false,
  maxLines = 6,
  large = false,
}: {
  lines: MoneyLine[];
  /** Shown when there is nothing to show. */
  emptyText: string;
  /** Say "one-time" beside prices that are paid once (the pipeline, where intervals sit apart). */
  showOneTime?: boolean;
  maxLines?: number;
  large?: boolean;
}) {
  if (lines.length === 0) {
    return (
      <span
        className={cn(
          "text-muted-foreground",
          large ? "text-lg font-semibold" : "text-sm",
        )}
      >
        {emptyText}
      </span>
    );
  }
  const shown = lines.slice(0, maxLines);
  const hidden = lines.slice(maxLines);
  return (
    <span className="flex flex-col gap-0.5">
      {shown.map((line, index) => (
        <span
          key={line.key}
          className={cn(
            large && index === 0
              ? "text-3xl font-semibold"
              : large
                ? "text-base font-semibold"
                : "text-sm font-medium",
            line.late && LATE_TEXT_CLASS,
          )}
        >
          <MoneyValue
            amount={line.amount}
            currency={line.currency}
            interval={line.interval ?? "ONE_TIME"}
          />
          {showOneTime && line.interval === "ONE_TIME" ? (
            <span className="ms-1.5 text-xs font-normal text-muted-foreground">
              one-time
            </span>
          ) : null}
        </span>
      ))}
      {hidden.length > 0 ? (
        <>
          <span aria-hidden className="text-xs text-muted-foreground">
            +{hidden.length} more
          </span>
          <span className="sr-only">
            Also:{" "}
            {hidden
              .map((line) => {
                const spoken = line.interval ? PERIOD_SPOKEN[line.interval] : null;
                return `${formatMoney(line.amount, line.currency)}${spoken ? ` ${spoken}` : ""}`;
              })
              .join(", ")}
          </span>
        </>
      ) : null}
    </span>
  );
}
