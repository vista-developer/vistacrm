"use client";

import { ContentSurface } from "@/components/layout/ContentSurface";
import { DealStageChart } from "@/components/dashboard/DealStageChart";
import { FunnelChart } from "@/components/dashboard/FunnelChart";
import { MoneyChart } from "@/components/dashboard/MoneyChart";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useStoredChoice } from "@/hooks/useStoredChoice";
import type { Dashboard } from "@/types";

const CHART_TABS = ["money", "deals", "leads"] as const;
type ChartTab = (typeof CHART_TABS)[number];

/**
 * The chart card: Money, Deals and Leads, each tab only when the reader may see its section (the
 * tab is not drawn otherwise). Money and Leads ask the server only while their tab is shown;
 * Deals draws from the dashboard's own data. The chosen tab is remembered on this device.
 */
export function DashboardCharts({ data }: { data: Dashboard }) {
  const { overview } = data;
  const available: ChartTab[] = [
    ...(overview.moneyReceived ? (["money"] as const) : []),
    ...(overview.pipeline ? (["deals"] as const) : []),
    ...(overview.leads ? (["leads"] as const) : []),
  ];
  const { stored, choose } = useStoredChoice<ChartTab>(
    "vista.dashboard.chart",
    CHART_TABS,
  );
  if (available.length === 0) return null;
  const tab = stored && available.includes(stored) ? stored : available[0];

  return (
    <ContentSurface aria-labelledby="dashboard-charts" className="flex flex-col gap-4">
      <h2 id="dashboard-charts" className="text-base font-semibold">
        Charts
      </h2>
      <Tabs value={tab} onValueChange={(next) => choose(next as ChartTab)}>
        <TabsList className="max-md:h-12">
          {available.includes("money") ? (
            <TabsTrigger value="money" className="max-md:min-h-11">
              Money
            </TabsTrigger>
          ) : null}
          {available.includes("deals") ? (
            <TabsTrigger value="deals" className="max-md:min-h-11">
              Deals
            </TabsTrigger>
          ) : null}
          {available.includes("leads") ? (
            <TabsTrigger value="leads" className="max-md:min-h-11">
              Leads
            </TabsTrigger>
          ) : null}
        </TabsList>
        <TabsContent value="money" className="pt-3">
          <MoneyChart companyCurrency={data.companyCurrency} />
        </TabsContent>
        <TabsContent value="deals" className="pt-3">
          {overview.pipeline ? <DealStageChart pipeline={overview.pipeline} /> : null}
        </TabsContent>
        <TabsContent value="leads" className="pt-3">
          <FunnelChart />
        </TabsContent>
      </Tabs>
    </ContentSurface>
  );
}
