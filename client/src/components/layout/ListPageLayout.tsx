import type { ReactNode } from "react";
import { MAIN_PADDING_INVERSE } from "@/lib/shell-padding";
import { cn } from "@/lib/utils";

/**
 * Full-bleed list page: fills the area under `AppHeader` on `bg-card`, edge to edge.
 * It cancels `AppShell`'s main padding with its own negative margins (`MAIN_PADDING_INVERSE`), so it
 * never depends on, or changes, another page. From `md` up the layout is the viewport height
 * minus the h-14 header, the shell panel's 1 rem of outer margin and its 1 px top and bottom border (2 px), and the page does not scroll: `toolbar` and `footer` stay put and only
 * the body scrolls (its scroller needs `min-h-0 flex-1`). Below `md` the page scrolls normally,
 * with room for the fixed bottom nav. Slots draw their own single `border-border/60` line.
 * `stickyToolbar` (default off) pins the toolbar slot under the header below `md`, so a
 * selection bar stays reachable while a phone scrolls the rows.
 */
export function ListPageLayout({
  toolbar,
  footer,
  stickyToolbar = false,
  children,
}: {
  toolbar?: ReactNode;
  footer?: ReactNode;
  stickyToolbar?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        MAIN_PADDING_INVERSE,
        "flex flex-1 flex-col bg-card text-card-foreground max-md:pb-24 md:h-[calc(100svh-4.5rem-2px)] md:flex-none md:overflow-hidden",
      )}
    >
      {toolbar ? (
        <div
          className={cn(
            "shrink-0 border-b border-border/60",
            stickyToolbar &&
              "max-md:sticky max-md:top-14 max-md:z-10 max-md:bg-card",
          )}
        >
          {toolbar}
        </div>
      ) : null}
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      {footer ? (
        <div className="shrink-0 border-t border-border/60 px-4 py-2 lg:px-6">
          {footer}
        </div>
      ) : null}
    </div>
  );
}
