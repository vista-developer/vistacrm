"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { visibleReportTabs } from "@/lib/reports";
import { isNavItemActive } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { useGetMeQuery } from "@/store/api/authApi";

/**
 * URL-driven link tabs for the reports the reader may open (UX only). Switching tabs keeps the
 * chosen period (`from` and `to`) and nothing else, because the other filters belong to one tab.
 */
export function ReportsTabs() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { data: me } = useGetMeQuery();
  const tabs = visibleReportTabs(me);
  if (tabs.length === 0) return null;

  const period = new URLSearchParams();
  for (const key of ["from", "to"]) {
    const value = searchParams.get(key);
    if (value) period.set(key, value);
  }
  const query = period.toString();

  return (
    <nav aria-label="Report sections" className="border-b">
      <ul className="-mb-px flex gap-1 overflow-x-auto">
        {tabs.map((tab) => {
          const active = isNavItemActive(pathname, tab.href);
          return (
            <li key={tab.href} className="shrink-0">
              <Link
                href={query ? `${tab.href}?${query}` : tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center border-b-2 px-4 py-3 text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  active
                    ? "border-primary font-medium text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
