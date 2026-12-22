import { Skeleton } from "@/components/ui/skeleton";
import { formatMoney } from "@/lib/money";
import type { ReceivablesSummary } from "@/types";

/**
 * Totals per currency above the periods: still to pay, overdue and due in the next 30 days. One
 * line per currency, because amounts in different currencies are never added together.
 */
export function ReceivablesStrip({
  summary,
  isLoading,
  isError,
}: {
  summary: ReceivablesSummary | undefined;
  isLoading: boolean;
  isError: boolean;
}) {
  if (isLoading) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading totals"
        className="px-4 py-3 lg:px-6"
      >
        <Skeleton className="h-5 w-2/3" />
      </div>
    );
  }
  if (isError || !summary) {
    return (
      <p className="px-4 py-3 text-sm text-muted-foreground lg:px-6">
        Totals could not be loaded.
      </p>
    );
  }
  if (summary.byCurrency.length === 0) return null;
  return (
    <ul
      aria-label="Totals by currency"
      className="grid gap-1 border-b border-border/60 px-4 py-3 text-sm lg:px-6"
    >
      {summary.byCurrency.map((row) => (
        <li
          key={row.currency}
          className="flex flex-wrap gap-x-4 gap-y-0.5 tabular-nums"
        >
          <span>
            <span className="text-muted-foreground">Still to pay </span>
            <span className="font-medium">
              {formatMoney(row.outstanding, row.currency)}
            </span>
          </span>
          <span>
            <span className="text-muted-foreground">Overdue </span>
            <span className="font-medium">
              {formatMoney(row.overdue, row.currency)}
            </span>
          </span>
          <span>
            <span className="text-muted-foreground">Next 30 days </span>
            <span className="font-medium">
              {formatMoney(row.dueNext30Days, row.currency)}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
