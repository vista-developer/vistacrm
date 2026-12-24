"use client";

import { listFilterChips, type FilterChip } from "@/components/common/ActiveFilterChips";
import { MultiFilterSelect } from "@/components/common/MultiFilterSelect";
import { OwnerFilterSelect } from "@/components/common/OwnerFilterSelect";
import { ChartEmpty } from "@/components/dashboard/ChartFrame";
import { DealStageChart } from "@/components/dashboard/DealStageChart";
import { FunnelView } from "@/components/dashboard/FunnelView";
import { LeadsByStaffTable } from "@/components/dashboard/LeadsByStaffTable";
import { RankCard } from "@/components/dashboard/RankCard";
import { SourceRows } from "@/components/dashboard/RankLists";
import { ClosedDealsCard } from "@/components/reports/ClosedDealsCard";
import { ReportToolbar } from "@/components/reports/ReportFilters";
import {
  ReportTableDownload,
  type ReportExportArgs,
} from "@/components/reports/ReportTableDownload";
import {
  periodMessageFrom,
  ReportHidden,
  ReportInexactNote,
  ReportPanel,
  ReportStatRow,
  ReportStatus,
} from "@/components/reports/ReportParts";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import { useUrlQuery } from "@/hooks/useUrlQuery";
import { percentOf } from "@/lib/dashboard";
import {
  isUuid,
  joinListParam,
  listFieldHandlers,
  parseListParam,
} from "@/lib/list-params";
import { can } from "@/lib/permissions";
import {
  closedDealsLinks,
  periodError,
  periodParams,
  reachOf,
  readPeriod,
  salesLinks,
  salesStatCards,
} from "@/lib/reports";
import { useGetMeQuery } from "@/store/api/authApi";
import { useListLeadSourceOptionsQuery } from "@/store/api/leadSourcesApi";
import { useGetSalesReportQuery } from "@/store/api/reportsApi";
import type { SalesReport } from "@/types";

const CLEAR = { owner: null, source: null };

/**
 * The Sales tab: leads received and converted, deals won and the win rate, the lead funnel, where
 * leads came from, leads by staff, deals won and lost, and open deals by stage. The period, the
 * staff and the lead sources live in the address. Every figure opens its list (see `lib/reports`).
 */
export function SalesReportView() {
  const { searchParams, latestParams, setParams } = useUrlQuery();
  const { data: me } = useGetMeQuery();
  const today = useCompanyToday();
  const canLeads = can(me, "LEADS", "view");
  const canDeals = can(me, "DEALS", "view");
  const ownerModule = canLeads ? "LEADS" : "DEALS";
  const myId = me?.user.id;

  const period = readPeriod(searchParams, today);
  const clientError = periodError(period);
  const owners = parseListParam(searchParams.get("owner"), isUuid);
  const sources = canLeads ? parseListParam(searchParams.get("source"), isUuid) : [];
  const latestOwners = parseListParam(latestParams.get("owner"), isUuid);
  const latestSources = canLeads ? parseListParam(latestParams.get("source"), isUuid) : [];

  const reach = reachOf(me, [...(canLeads ? ["LEADS" as const] : []), ...(canDeals ? ["DEALS" as const] : [])]);
  const showOwnerFilter = reach !== undefined && reach !== "OWN";

  const args = {
    from: period.from,
    to: period.to,
    ownerIds: joinListParam(showOwnerFilter ? owners : []),
    sourceIds: joinListParam(sources),
  };
  const query = useGetSalesReportQuery(
    args,
    { skip: clientError !== null || !me, refetchOnMountOrArgChange: true },
  );

  const sourceOptions = useListLeadSourceOptionsQuery(undefined, { skip: !canLeads });
  const sourceName = (id: string) =>
    sourceOptions.data?.items.find((s) => s.id === id)?.name ?? "Selected source";
  const names = useSelectedFilterNames({
    module: ownerModule,
    owners: latestOwners,
    tags: [],
    myId,
    rows: [
      ...(query.data?.leads?.byOwner ?? []).map((r) => ({
        owner: { id: r.owner.id, name: r.owner.name, isActive: r.owner.active },
        tags: [],
      })),
      ...(query.data?.closedDeals?.byOwner ?? []).map((r) => ({
        owner: { id: r.owner.id, name: r.owner.name, isActive: r.owner.active },
        tags: [],
      })),
    ],
  });
  const fields = {
    owner: listFieldHandlers(setParams, "owner", {
      accept: isUuid,
      onPick: (id, label) => names.pick("owner", id, label),
    }),
    source: listFieldHandlers(setParams, "source", { accept: isUuid }),
  };

  const chips: FilterChip[] = [
    ...(showOwnerFilter
      ? listFilterChips({
          key: "owner",
          label: "Staff",
          values: latestOwners,
          nameOf: names.ownerName,
          ...fields.owner,
        })
      : []),
    ...listFilterChips({
      key: "source",
      label: "Source",
      values: latestSources,
      nameOf: sourceName,
      ...fields.source,
    }),
  ];
  const activeCount =
    (showOwnerFilter && latestOwners.length > 0 ? 1 : 0) + (latestSources.length > 0 ? 1 : 0);

  const filterFields =
    showOwnerFilter || canLeads ? (
      <>
        {showOwnerFilter ? (
          <OwnerFilterSelect
            module={ownerModule}
            label="Staff"
            selected={latestOwners}
            myId={myId}
            nameOf={names.ownerName}
            onToggle={fields.owner.onToggle}
            onClear={fields.owner.onClear}
          />
        ) : null}
        {canLeads ? (
          <MultiFilterSelect
            label="Lead source"
            allLabel="All sources"
            options={(sourceOptions.data?.items ?? []).map((s) => ({
              value: s.id,
              label: s.isActive ? s.name : `${s.name} (inactive)`,
            }))}
            selected={latestSources}
            nameOf={sourceName}
            onToggle={fields.source.onToggle}
            onClear={fields.source.onClear}
          />
        ) : null}
      </>
    ) : null;

  return (
    <div className="flex flex-col gap-4 md:gap-6">
      <ReportToolbar
        period={period}
        today={today}
        periodError={clientError ?? periodMessageFrom(query.error)}
        onPeriodChange={(next) => setParams(periodParams(next, today))}
        fields={filterFields}
        activeCount={activeCount}
        chips={chips}
        onClearAll={() => setParams(CLEAR)}
        reach={query.data?.leads?.reach ?? query.data?.closedDeals?.reach ?? reach}
      />
      {clientError ? null : (
        <ReportStatus query={query} loadingLabel="Loading the sales report">
          {(report) => <SalesBody report={report} period={period} sourceIds={sources} args={args} />}
        </ReportStatus>
      )}
    </div>
  );
}

function SalesBody({
  report,
  period,
  sourceIds,
  args,
}: {
  report: SalesReport;
  period: { from: string; to: string };
  sourceIds: string[];
  args: ReportExportArgs;
}) {
  const { leads, closedDeals, openDeals } = report;
  const leadLinks = leads ? salesLinks(period, leads.links, sourceIds) : null;
  const dealLinks = closedDeals
    ? closedDealsLinks(period, closedDeals.links, {
        won: closedDeals.wonStageId,
        lost: closedDeals.lostStageId,
      })
    : null;
  const inexact =
    (leads !== null && !leads.links.exact) ||
    (closedDeals !== null && !closedDeals.links.exact) ||
    (openDeals !== null && !openDeals.links.exact);

  return (
    <>
      <ReportInexactNote show={inexact} />
      <ReportStatRow cards={salesStatCards(report, period, sourceIds)} />
      <div className="grid gap-4 md:gap-6 xl:grid-cols-2">
        <ReportPanel id="report-funnel" title="Lead funnel">
          {leads && leadLinks ? (
            <FunnelView
              data={{
                funnel: leads.funnel,
                alsoCounted: leads.alsoCounted,
                // Won here counts converted leads in this group, which no list shows.
                wonStageId: null,
              }}
              linkFor={(step) => (step === "won" ? null : leadLinks.funnelStep(step))}
            />
          ) : (
            <ReportHidden>You can&apos;t see leads</ReportHidden>
          )}
        </ReportPanel>
        {leads && leadLinks ? (
          <RankCard
            id="report-sources"
            title="Where leads came from"
            controls={
              <>
                <p className="text-sm text-muted-foreground">
                  Leads received, and how many were converted.
                </p>
                <span className="ms-auto">
                  <ReportTableDownload
                    tab="sales"
                    table="leads-by-source"
                    title="Where leads came from"
                    args={args}
                  />
                </span>
              </>
            }
            state={leads.bySource.length === 0 ? "empty" : "ready"}
            empty="No leads received in this period."
            onRetry={() => undefined}
            retrying={false}
          >
            <SourceRows
              rows={leads.bySource.map((row) => ({
                source: row.source,
                count: row.received,
                detail: `${row.converted} converted${row.won !== null ? ` · ${row.won} won` : ""} · ${percentOf(row.converted, row.received)}%`,
              }))}
              hrefFor={(sourceId) => leadLinks.source(sourceId)}
            />
          </RankCard>
        ) : (
          <ReportPanel id="report-sources" title="Where leads came from">
            <ReportHidden>You can&apos;t see leads</ReportHidden>
          </ReportPanel>
        )}
      </div>
      {leads && leadLinks && leads.reach !== "OWN" ? (
        <ReportPanel
          id="report-staff"
          title="Leads by staff"
          note="Where each lead is now"
          actions={
            <ReportTableDownload
              tab="sales"
              table="leads-by-staff"
              title="Leads by staff"
              args={args}
            />
          }
        >
          {leads.byOwner.length === 0 ? (
            <ChartEmpty>No leads received in this period.</ChartEmpty>
          ) : (
            <LeadsByStaffTable
              extraColumns
              rows={leads.byOwner}
              totals={leads.ownerTotals}
              linkFor={(column, ownerId) => leadLinks.staffColumn(column, ownerId)}
            />
          )}
        </ReportPanel>
      ) : null}
      <div className="grid gap-4 md:gap-6 xl:grid-cols-2">
        <ReportPanel
          id="report-closed"
          title="Deals won and lost"
          actions={
            closedDeals ? (
              <div className="flex items-center">
                {closedDeals.reach !== "OWN" ? (
                  <ReportTableDownload
                    tab="sales"
                    table="closed-by-staff"
                    title="Deals won and lost by staff"
                    args={args}
                  />
                ) : null}
                <ReportTableDownload
                  tab="sales"
                  table="lost-reasons"
                  title="Lost reasons"
                  args={args}
                />
              </div>
            ) : null
          }
        >
          {closedDeals && dealLinks ? (
            <ClosedDealsCard
              data={closedDeals}
              showStaff={closedDeals.reach !== "OWN"}
              links={dealLinks}
            />
          ) : (
            <ReportHidden>You can&apos;t see deals</ReportHidden>
          )}
        </ReportPanel>
        <ReportPanel
          id="report-open-deals"
          title="Open deals by stage"
          note="Today"
          actions={
            openDeals ? (
              <ReportTableDownload
                tab="sales"
                table="open-by-stage"
                title="Open deals by stage"
                args={args}
              />
            ) : null
          }
        >
          {openDeals ? (
            <DealStageChart
              pipeline={openDeals}
              ownerIds={openDeals.links.ownerIds}
              links={openDeals.links.exact && openDeals.links.ownerIds?.length !== 0}
              caption="Open deals by stage today. Bars count deals."
            />
          ) : (
            <ReportHidden>You can&apos;t see deals</ReportHidden>
          )}
        </ReportPanel>
      </div>
    </>
  );
}
