"use client";

import type { ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { CheckmarkCircle02Icon } from "@hugeicons/core-free-icons";
import { AttentionItem } from "@/components/dashboard/AttentionItem";
import {
  DeskRangePicker,
  useDeskRange,
} from "@/components/dashboard/DeskRange";
import { FollowUpsByStaff } from "@/components/dashboard/FollowUpsByStaff";
import { LeadsByStaff } from "@/components/dashboard/LeadsByStaff";
import { MyFollowUps, MyNewLeads } from "@/components/dashboard/MyRows";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useStoredChoice } from "@/hooks/useStoredChoice";
import { attentionItemsFor } from "@/lib/dashboard";
import { useGetDashboardFollowUpsByOwnerQuery } from "@/store/api/dashboardApi";
import type { Dashboard } from "@/types";

const DESK_TABS = ["attention", "leads", "followups"] as const;
type DeskTab = (typeof DESK_TABS)[number];

const NOTHING = (
  <p className="rounded-xl bg-muted/30 px-3 py-4 text-sm text-muted-foreground">
    Nothing for you here.
  </p>
);

/** Leads tab: leads by staff (wider reach), then the reader's own new leads to contact. */
function LeadsTab({ data, staff }: { data: Dashboard; staff: boolean }) {
  const desk = useDeskRange("vista.dashboard.leads-range");
  const own = (data.myRows.newLeads?.total ?? 0) > 0;
  return (
    <div className="flex flex-col gap-4">
      {staff ? <DeskRangePicker desk={desk} /> : null}
      {staff ? <LeadsByStaff desk={desk} /> : null}
      <MyNewLeads data={data} />
      {!staff && !own ? NOTHING : null}
    </div>
  );
}

/** Follow-ups tab: follow-ups by staff (wider reach), then the reader's own due today or late. */
function FollowUpsTab({ data }: { data: Dashboard }) {
  const desk = useDeskRange("vista.dashboard.followups-range");
  // The same request the table makes, so this costs nothing extra: it says whether the table is
  // drawn (null for readers whose reach is their own).
  const staffQuery = useGetDashboardFollowUpsByOwnerQuery(desk.range, {
    skip: desk.error !== null,
  });
  const staff = staffQuery.data !== null;
  const own = (data.myRows.followUps?.total ?? 0) > 0;
  return (
    <div className="flex flex-col gap-4">
      {staff ? <DeskRangePicker desk={desk} /> : null}
      {staff ? <FollowUpsByStaff desk={desk} /> : null}
      <MyFollowUps data={data} />
      {!staff && !own ? NOTHING : null}
    </div>
  );
}

/**
 * The operations desk: "Needs attention" (counted items that open their filtered lists), "Leads"
 * and "Follow-ups". The last two each show a staff table for readers who can see a team or the
 * company, with a date range, and then the reader's own rows. A tab appears only when the reader
 * may see its list. Opens on Needs attention when it has any item; the tab the reader chose is
 * remembered on this device.
 */
export function OperationsDesk({ data }: { data: Dashboard }) {
  const items = attentionItemsFor(data);
  const staffLeads =
    data.overview.leads !== null && data.overview.leads.reach !== "OWN";
  const hasLeads = staffLeads || data.myRows.newLeads !== null;
  const hasFollowUps = data.myRows.followUps !== null;
  const available: DeskTab[] = [
    "attention",
    ...(hasLeads ? (["leads"] as const) : []),
    ...(hasFollowUps ? (["followups"] as const) : []),
  ];
  const { stored, choose } = useStoredChoice<DeskTab>(
    "vista.dashboard.desk",
    DESK_TABS,
  );
  const tab: DeskTab =
    stored && available.includes(stored)
      ? stored
      : items.length > 0
        ? "attention"
        : (available[1] ?? "attention");

  const attention =
    items.length === 0 ? (
      <div className="flex items-center gap-3 rounded-xl bg-muted/30 px-3 py-6 text-sm text-muted-foreground">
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

  const panel = (value: DeskTab, children: ReactNode) => (
    <TabsContent value={value} className="pt-3">
      {children}
    </TabsContent>
  );

  return (
    <ContentSurface
      aria-labelledby="dashboard-desk"
      className="flex flex-col gap-4"
    >
      <h2 id="dashboard-desk" className="text-base font-semibold">
        Operations desk
      </h2>
      {available.length > 1 ? (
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
            {hasLeads ? (
              <TabsTrigger value="leads" className="max-md:min-h-11">
                Leads
              </TabsTrigger>
            ) : null}
            {hasFollowUps ? (
              <TabsTrigger value="followups" className="max-md:min-h-11">
                Follow-ups
              </TabsTrigger>
            ) : null}
          </TabsList>
          {panel("attention", attention)}
          {hasLeads
            ? panel("leads", <LeadsTab data={data} staff={staffLeads} />)
            : null}
          {hasFollowUps
            ? panel("followups", <FollowUpsTab data={data} />)
            : null}
        </Tabs>
      ) : (
        attention
      )}
    </ContentSurface>
  );
}
