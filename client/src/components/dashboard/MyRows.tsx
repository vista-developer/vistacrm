"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { Alert02Icon } from "@hugeicons/core-free-icons";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import { shortDay } from "@/lib/company-time";
import { dashboardLinks, LATE_TEXT_CLASS } from "@/lib/dashboard";
import { describeDue, FOLLOW_UP_ICON, followUpTitle } from "@/lib/follow-ups";
import { relativeTime } from "@/lib/relative-time";
import { servicePeriodLabel } from "@/lib/service-work";
import { cn } from "@/lib/utils";
import type { Dashboard } from "@/types";

const MAX_ROWS = 3;

const rowClass = cn(
  "flex min-h-10 items-center gap-3 rounded-lg px-2 py-1.5 outline-none max-md:min-h-11 transition-colors",
  "hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50",
);

function Group({
  title,
  total,
  seeAll,
  children,
}: {
  title: string;
  total: number;
  seeAll: string;
  children: ReactNode;
}) {
  if (total === 0) return null;
  return (
    <section className="flex flex-col gap-1 rounded-xl bg-muted/30 p-1.5">
      <div className="flex items-baseline justify-between gap-3 px-2">
        <h3 className="text-sm font-medium">
          {title}
          <span className="text-muted-foreground tabular-nums"> · {total}</span>
        </h3>
        <Link
          href={seeAll}
          className="text-sm text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 max-md:py-3"
        >
          See all<span className="sr-only"> {title.toLowerCase()}</span>
        </Link>
      </div>
      <ul className="divide-y divide-border/40">{children}</ul>
    </section>
  );
}

/** Late is red with the alert icon and the word; the sentence is the same without colour. */
function DueText({ late, children }: { late: boolean; children: string }) {
  return (
    <span
      className={cn(
        "flex shrink-0 items-center gap-1 text-xs text-muted-foreground",
        late && cn("font-medium", LATE_TEXT_CLASS),
      )}
    >
      {late ? (
        <HugeiconsIcon
          icon={Alert02Icon}
          strokeWidth={2}
          className="size-3.5"
          aria-hidden
        />
      ) : null}
      {children}
    </span>
  );
}

/** The reader's follow-ups due today or late (3 rows, See all). Drawn only when there are some. */
export function MyFollowUps({ data }: { data: Dashboard }) {
  const timeZone = useCompanyTimeZone();
  const { myRows, today, me } = data;
  if (!myRows.followUps || myRows.followUps.total === 0) return null;
  return (
    <Group
      title="Your follow-ups"
      total={myRows.followUps.total}
      seeAll={dashboardLinks.followUps(me.id)}
    >
      {myRows.followUps.items.slice(0, MAX_ROWS).map((row) => {
        const text = describeDue(row, timeZone, today, undefined, "Late").text;
        return (
          <li key={row.id}>
            <Link
              href={dashboardLinks.followUpRecord(row, me.id)}
              className={rowClass}
            >
              <HugeiconsIcon
                icon={FOLLOW_UP_ICON[row.type]}
                strokeWidth={2}
                className="size-4.5 shrink-0 text-muted-foreground"
                aria-hidden
              />
              <span className="min-w-0 flex-1 truncate text-sm">
                <span className="font-medium">{followUpTitle(row)}</span>
                <span className="text-muted-foreground">
                  {" "}
                  · {row.record?.name ?? "A record you can't see"}
                </span>
              </span>
              <DueText late={row.late}>{text}</DueText>
            </Link>
          </li>
        );
      })}
    </Group>
  );
}

/** The reader's new leads to contact (3 rows, See all). Drawn only when there are some. */
export function MyNewLeads({ data }: { data: Dashboard }) {
  const { myRows, me } = data;
  if (!myRows.newLeads || myRows.newLeads.total === 0) return null;
  return (
    <Group
      title="New leads to contact"
      total={myRows.newLeads.total}
      seeAll={dashboardLinks.leadsNotContacted(me.id)}
    >
      {myRows.newLeads.items.slice(0, MAX_ROWS).map((row) => (
        <li key={row.id}>
          <Link href={`/leads/${row.id}`} className={rowClass}>
            <span className="min-w-0 flex-1 truncate text-sm">
              <span className="font-medium">{row.name}</span>
              <span className="text-muted-foreground">
                {" "}
                · {row.source?.name ?? "No source"}
              </span>
            </span>
            <span className="shrink-0 text-xs text-muted-foreground">
              Added {relativeTime(row.createdAt)}
            </span>
          </Link>
        </li>
      ))}
    </Group>
  );
}

/** The reader's next service work (3 rows, See all). Drawn only when there is some. */
export function MyNextWork({ data }: { data: Dashboard }) {
  const { myRows, today, me } = data;
  if (!myRows.work || myRows.work.total === 0) return null;
  return (
    <Group
      title="Your next work"
      total={myRows.work.total}
      seeAll={dashboardLinks.serviceMine(me.id)}
    >
      {myRows.work.items.slice(0, MAX_ROWS).map((row) => (
        <li key={row.id}>
          <Link
            href={dashboardLinks.workSheet(row.id, me.id)}
            className={rowClass}
          >
            <span className="min-w-0 flex-1 truncate text-sm">
              <span className="font-medium">
                {row.client.name ?? "Hidden company"}
              </span>
              <span className="text-muted-foreground">
                {" "}
                · {row.service.name} ·{" "}
                {servicePeriodLabel(row.periodStart, row.periodEnd)}
              </span>
            </span>
            <DueText late={row.late}>
              {row.late
                ? `Late · due ${shortDay(row.dueDate, today)}`
                : `Due ${shortDay(row.dueDate, today)}`}
            </DueText>
          </Link>
        </li>
      ))}
    </Group>
  );
}
