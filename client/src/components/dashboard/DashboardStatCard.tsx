import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  ArrowDownRight01Icon,
  ArrowUpRight01Icon,
} from "@hugeicons/core-free-icons";
import { MoneyValue } from "@/components/common/MoneyValue";
import { ACCENT_CHIP } from "@/lib/chart-colors";
import { LATE_TEXT_CLASS, type StatCardSpec } from "@/lib/dashboard";
import { cn } from "@/lib/utils";

/**
 * A compact headline figure (about 80 px): an icon chip on the left, a small uppercase label
 * over the figure, and a short caption or comparison on the right of the figure's line. Every
 * card has the same shape, so a row of them is one height. Money shows its first currency on one
 * line, plus "+N more" as text. The whole card is one link to the list that shows the same
 * records. Late is red only when the figure is a late count above zero, and the caption says
 * "late" too. A comparison arrow always comes with words and is never coloured good or bad.
 */
export function DashboardStatCard({ spec }: { spec: StatCardSpec }) {
  const late =
    (spec.figure.kind === "count" && spec.figure.late) ||
    (spec.figure.kind === "money" && spec.figure.line.late === true);
  const accent = late ? "coral" : spec.accent;
  const { detail } = spec;
  const compared = detail.mark === "up" || detail.mark === "down";
  const shellClass = cn(
    "flex h-full min-h-20 min-w-0 items-center gap-3 rounded-2xl bg-card p-4 text-card-foreground ring-1 ring-foreground/5 outline-none transition-colors",
    "hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50",
  );
  const caption = (
    <>
      {detail.mark === "late" ? (
        <HugeiconsIcon
          icon={Alert02Icon}
          strokeWidth={2}
          className="size-3.5 shrink-0"
          aria-hidden
        />
      ) : null}
      {compared ? (
        <HugeiconsIcon
          icon={
            detail.mark === "up" ? ArrowUpRight01Icon : ArrowDownRight01Icon
          }
          strokeWidth={2}
          className="size-3.5 shrink-0"
          aria-hidden
        />
      ) : null}
      <span className="min-w-0 truncate" title={detail.text}>
        {detail.text}
      </span>
    </>
  );
  const body = (
    <>
      <span
        aria-hidden
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-xl",
          late ? "bg-destructive/10 text-destructive" : ACCENT_CHIP[accent],
        )}
      >
        <HugeiconsIcon icon={spec.icon} strokeWidth={2} className="size-5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span
          title={spec.label}
          className="truncate text-[11px] font-semibold tracking-wide text-muted-foreground uppercase"
        >
          {spec.label}
        </span>
        <span className="flex flex-wrap items-baseline justify-between gap-x-2">
          <span
            className={cn(
              "flex min-w-0 items-baseline gap-1.5 text-xl font-semibold tabular-nums",
              late && LATE_TEXT_CLASS,
            )}
          >
            {spec.figure.kind === "count" ? (
              <>
                {spec.figure.value}
                {spec.figure.suffix ?? ""}
              </>
            ) : (
              <>
                <MoneyValue
                  amount={spec.figure.line.amount}
                  currency={spec.figure.line.currency}
                  interval="ONE_TIME"
                  className="truncate"
                />
                {spec.figure.more > 0 ? (
                  <span className="shrink-0 text-xs font-normal text-muted-foreground">
                    +{spec.figure.more} more
                  </span>
                ) : null}
              </>
            )}
          </span>
          {spec.detailHref ? (
            <Link
              href={spec.detailHref}
              className={cn(
                "pointer-events-auto relative z-10 flex min-w-0 items-center gap-1 rounded-sm text-xs text-muted-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 max-md:min-h-11",
              )}
            >
              {caption}
            </Link>
          ) : (
            <span
              className={cn(
                "flex min-w-0 items-center gap-1 text-xs text-muted-foreground",
                detail.mark === "late" && cn("font-medium", LATE_TEXT_CLASS),
              )}
            >
              {caption}
            </span>
          )}
        </span>
      </span>
    </>
  );
  // A figure that may not open a list (a report narrower than its lists) is plain text.
  if (!spec.href) {
    return (
      <div className={cn(shellClass, "hover:bg-card")}>{body}</div>
    );
  }
  // A caption with its own list needs two links, which cannot nest: the card's link covers it
  // from behind and the caption link sits above.
  if (spec.detailHref) {
    return (
      <div className={cn(shellClass, "relative")}>
        <Link
          href={spec.href}
          aria-label={spec.label}
          className="absolute inset-0 rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        <span className="pointer-events-none flex min-w-0 flex-1 items-center gap-3">
          {body}
        </span>
      </div>
    );
  }
  return (
    <Link href={spec.href} className={shellClass}>
      {body}
    </Link>
  );
}
