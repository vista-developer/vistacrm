import { ACCENT_FILL, type Accent } from "@/lib/chart-colors";
import { cn } from "@/lib/utils";

export type MiniBarPart = { value: number; accent: Accent };

/**
 * A thin segmented bar drawn from counts (no inline style: the widths are SVG attributes). The
 * parts sit side by side and share the full width in proportion to their counts; an empty bar is
 * just the track. It only decorates: the numbers it shows are always written beside it.
 */
export function MiniBar({
  parts,
  total: wholeOverride,
  className,
}: {
  parts: MiniBarPart[];
  /** The whole the parts are out of (for example 100 for a percent); by default their sum. */
  total?: number;
  className?: string;
}) {
  const total = wholeOverride ?? parts.reduce((sum, part) => sum + part.value, 0);
  let offset = 0;
  return (
    <svg
      aria-hidden
      viewBox="0 0 100 4"
      preserveAspectRatio="none"
      className={cn("block h-1.5 w-full overflow-hidden rounded-full", className)}
    >
      <rect width="100" height="4" className="fill-muted" />
      {total > 0
        ? parts.map((part, index) => {
            const width = (part.value / total) * 100;
            const x = offset;
            offset += width;
            return width > 0 ? (
              <rect
                key={index}
                x={x}
                width={width}
                height="4"
                className={ACCENT_FILL[part.accent]}
              />
            ) : null;
          })
        : null}
    </svg>
  );
}
