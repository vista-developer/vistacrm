"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { CheckmarkCircle02Icon } from "@hugeicons/core-free-icons";
import { AttentionItem } from "@/components/dashboard/AttentionItem";
import { FollowUpsByStaff } from "@/components/dashboard/FollowUpsByStaff";
import { LeadsByStaff } from "@/components/dashboard/LeadsByStaff";
import { TodayList } from "@/components/dashboard/TodayList";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useStoredChoice } from "@/hooks/useStoredChoice";
import { attentionItemsFor, REACH_LABEL } from "@/lib/dashboard";
import type { Dashboard, DashboardReach } from "@/types";

const DESK_TABS = ["attention", "today"] as const;
type DeskTab = (typeof DESK_TABS)[number];

/** The widest reach among the sections the desk counts, for the caption. */
function deskReach(data: Dashboard): DashboardReach | null {
  const reaches = Object.values(data.overview)
    .map((section) => section?.reach)
    .filter((reach): reach is DashboardReach => reach !== undefined);
  if (reaches.includes("COMPANY")) return "COMPANY";
  if (reaches.includes("TEAM")) return "TEAM";
  return reaches.length > 0 ? "OWN" : null;
}

/**
 * The operations desk: "Needs attention" (counted items that open their filtered lists) and
 * "Today" (the reader's own rows). Opens on Needs attention when it has any item, else on Today;
 * the tab the reader chose is remembered on this device.
 */
export function OperationsDesk({ data }: { data: Dashboard }) {
  const items = attentionItemsFor(data);
  const hasStaffLeads =
    data.overview.leads !== null && data.overview.leads.reach !== "OWN";
  const hasToday =
    hasStaffLeads || Object.values(data.myRows).some((rows) => rows !== null);
  const { stored, choose } = useStoredChoice<DeskTab>(
    "vista.dashboard.desk",
    DESK_TABS,
  );
  const reach = deskReach(data);
  const fallback: DeskTab =
    items.length > 0 || !hasToday ? "attention" : "today";
  const tab: DeskTab = !hasToday ? "attention" : (stored ?? fallback);

  const attention =
    items.length === 0 ? (
      <div className="flex items-center gap-3 rounded-xl px-3 py-6 text-sm text-muted-foreground">
        <HugeiconsIcon
          icon={CheckmarkCircle02Icon}
          strokeWidth={2}
          className="size-5 text-primary"
          aria-hidden
        />
        Nothing needs attention right now.
      </div>
    ) : (
      <ul className="grid gap-1 sm:grid-cols-2">
        {items.map((item) => (
          <li key={item.key}>
            <AttentionItem item={item} />
          </li>
        ))}
      </ul>
    );

  return (
    <ContentSurface
      aria-labelledby="dashboard-desk"
      className="flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="dashboard-desk" className="text-base font-semibold">
          Operations desk
        </h2>
        {reach ? (
          <p className="text-xs text-muted-foreground">{REACH_LABEL[reach]}</p>
        ) : null}
      </div>
      {hasToday ? (
        <Tabs value={tab} onValueChange={(next) => choose(next as DeskTab)}>
          <TabsList className="max-md:h-12">
            <TabsTrigger value="attention" className="max-md:min-h-11">
              Needs attention
              {items.length > 0 ? (
                <Badge variant="secondary" aria-label={`${items.length} items`}>
                  {items.length}
                </Badge>
              ) : null}
            </TabsTrigger>
            <TabsTrigger value="today" className="max-md:min-h-11">
              Today
            </TabsTrigger>
          </TabsList>
          <TabsContent value="attention" className="pt-2">
            {attention}
          </TabsContent>
          <TabsContent value="today" className="flex flex-col gap-4 pt-2">
            {hasStaffLeads ? (
              <>
                <LeadsByStaff />
                <FollowUpsByStaff />
              </>
            ) : null}
            <TodayList data={data} withStaff={hasStaffLeads} />
          </TabsContent>
        </Tabs>
      ) : (
        attention
      )}
    </ContentSurface>
  );
}
