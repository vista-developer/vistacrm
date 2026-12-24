"use client";

import Link from "next/link";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { shortDay } from "@/lib/company-time";
import { dashboardLinks } from "@/lib/dashboard";
import { formatMoney } from "@/lib/money";
import type { Dashboard } from "@/types";

/**
 * The next bills to fall due (the next 30 days, earliest first): client, due date and what is
 * still to pay, right-aligned. A row opens that billing period; "See all" opens the same list.
 * Amounts stay in their own currency.
 */
export function BillsComingUp({
  bills,
}: {
  bills: NonNullable<Dashboard["comingUp"]["bills"]>;
}) {
  const today = useCompanyToday();
  return (
    <ContentSurface aria-labelledby="dashboard-bills" className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="dashboard-bills" className="text-base font-semibold">
          Bills coming up
        </h2>
        {bills.total > 0 ? (
          <Link
            href={dashboardLinks.billingNext30Days()}
            className="text-sm text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 max-md:py-3"
          >
            See all<span className="sr-only"> bills due in the next 30 days</span>
          </Link>
        ) : null}
      </div>
      {bills.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No bills due in the next 30 days.</p>
      ) : (
        <ul className="divide-y divide-border/60">
          {bills.items.map((bill) => (
            <li key={bill.id}>
              <Link
                href={dashboardLinks.billingCycle(bill.id)}
                className="flex min-h-11 items-center gap-3 rounded-lg px-2 py-2.5 outline-none transition-colors hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-medium wrap-anywhere">
                    {bill.client.name ?? "Hidden company"}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Due {shortDay(bill.dueDate, today)}
                  </span>
                </span>
                <span className="text-sm font-medium whitespace-nowrap tabular-nums">
                  {formatMoney(bill.outstanding, bill.currency)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </ContentSurface>
  );
}
