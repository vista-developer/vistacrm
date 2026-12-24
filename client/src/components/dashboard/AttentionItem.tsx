import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ACCENT_CHIP, ACCENT_TINT, type Accent } from "@/lib/chart-colors";
import { LATE_TEXT_CLASS, type AttentionItemSpec } from "@/lib/dashboard";
import { cn } from "@/lib/utils";

const TONE_ACCENT: Record<AttentionItemSpec["tone"], Accent> = {
  late: "coral",
  waiting: "amber",
  info: "blue",
};

/**
 * One row of "Needs attention": a round tinted icon chip, what it is, and its count in a pill.
 * The whole row opens the list that shows the same records. Only late items use the red chip,
 * with the alert icon, and their label says "late"; waiting items are amber, the rest blue.
 */
export function AttentionItem({ item }: { item: AttentionItemSpec }) {
  const accent = TONE_ACCENT[item.tone];
  const late = item.tone === "late";
  return (
    <Link
      href={item.href}
      className={cn(
        "flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 outline-none transition-colors",
        "hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-full",
          ACCENT_CHIP[accent],
        )}
      >
        <HugeiconsIcon icon={item.icon} strokeWidth={2} className="size-5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm font-medium wrap-anywhere">{item.label}</span>
        {item.detail ? (
          <span
            className={cn(
              "text-xs text-muted-foreground",
              late && LATE_TEXT_CLASS,
            )}
          >
            {item.detail}
          </span>
        ) : null}
      </span>
      <span
        className={cn(
          "min-w-9 rounded-full px-2.5 py-0.5 text-center text-sm font-semibold tabular-nums",
          ACCENT_TINT[accent],
          late && LATE_TEXT_CLASS,
        )}
      >
        {item.count}
      </span>
    </Link>
  );
}
