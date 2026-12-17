import type { ReactNode } from "react";

/**
 * One row of the activity timeline: clock time (from `sm`), a round marker, then the content.
 * `title` is the "who did what" line; `actions` (a menu) and, below `sm`, the clock sit beside
 * it. `children` is whatever hangs under the title.
 */
export function TimelineRow({
  at,
  clock,
  marker,
  title,
  actions,
  children,
}: {
  at: string;
  clock: string;
  marker: ReactNode;
  title: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="relative grid min-w-0 grid-cols-[2rem_minmax(0,1fr)] gap-x-2.5 py-3 sm:grid-cols-[4.5rem_2rem_minmax(0,1fr)] sm:gap-x-3">
      <time
        dateTime={at}
        className="hidden self-start pt-1.5 text-end text-xs whitespace-nowrap tabular-nums text-muted-foreground sm:block"
      >
        {clock}
      </time>
      <div
        aria-hidden="true"
        className="relative grid size-8 place-items-center rounded-full border border-border bg-card text-muted-foreground"
      >
        {marker}
      </div>
      <div className="grid min-w-0 gap-1.5">
        <div className="flex min-h-8 items-start gap-2">
          <div className="min-w-0 flex-1 pt-1.5">{title}</div>
          <time
            dateTime={at}
            className="pt-2 text-xs whitespace-nowrap tabular-nums text-muted-foreground sm:hidden"
          >
            {clock}
          </time>
          {actions}
        </div>
        {children}
      </div>
    </li>
  );
}
