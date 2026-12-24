"use client";

import { listFilterChips, type FilterChip } from "@/components/common/ActiveFilterChips";
import { MultiFilterSelect } from "@/components/common/MultiFilterSelect";
import { OwnerFilterSelect } from "@/components/common/OwnerFilterSelect";
import { ReportToolbar } from "@/components/reports/ReportFilters";
import {
  ReportTableDownload,
  type ReportExportArgs,
} from "@/components/reports/ReportTableDownload";
import {
  periodMessageFrom,
  ReportInexactNote,
  ReportPanel,
  ReportStatRow,
  ReportStatus,
} from "@/components/reports/ReportParts";
import { ServiceOutcomeTable } from "@/components/reports/ServiceOutcomeTable";
import { ServiceWorkChart } from "@/components/reports/ServiceWorkChart";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import { useUrlQuery } from "@/hooks/useUrlQuery";
import {
  isUuid,
  joinListParam,
  listFieldHandlers,
  parseListParam,
} from "@/lib/list-params";
import { can } from "@/lib/permissions";
import {
  monthInPeriod,
  periodError,
  periodParams,
  reachOf,
  readPeriod,
  serviceLinks,
  serviceStatCards,
} from "@/lib/reports";
import { useGetMeQuery } from "@/store/api/authApi";
import { useListServicesQuery } from "@/store/api/catalogApi";
import { useGetServiceWorkReportQuery } from "@/store/api/reportsApi";
import type { ServiceWorkReport } from "@/types";

const CLEAR = { who: null, service: null };

/**
 * The Service work tab: work due in the period, the on-time rate, work done late and work late
 * now; outcomes by month; and the same counts by service and by person. The period, the people
 * and the services live in the address.
 */
export function ServiceWorkReportView() {
  const { searchParams, latestParams, setParams } = useUrlQuery();
  const { data: me } = useGetMeQuery();
  const today = useCompanyToday();
  const myId = me?.user.id;
  const canCatalog = can(me, "CATALOG", "view");

  const period = readPeriod(searchParams, today);
  const clientError = periodError(period);
  const reach = reachOf(me, ["CLIENT_SERVICES"]);
  const showWhoFilter = reach !== undefined && reach !== "OWN";
  const who = showWhoFilter ? parseListParam(searchParams.get("who"), isUuid) : [];
  const latestWho = showWhoFilter ? parseListParam(latestParams.get("who"), isUuid) : [];
  const services = canCatalog ? parseListParam(searchParams.get("service"), isUuid) : [];
  const latestServices = canCatalog ? parseListParam(latestParams.get("service"), isUuid) : [];

  const args = {
    from: period.from,
    to: period.to,
    assigneeIds: joinListParam(who),
    serviceIds: joinListParam(services),
  };
  const query = useGetServiceWorkReportQuery(
    args,
    { skip: clientError !== null || !me, refetchOnMountOrArgChange: true },
  );

  const catalog = useListServicesQuery(undefined, { skip: !canCatalog });
  const serviceName = (id: string) =>
    catalog.data?.items.find((s) => s.id === id)?.name ??
    query.data?.byService.find((s) => s.service.id === id)?.service.name ??
    "Selected service";
  const names = useSelectedFilterNames({
    module: "CLIENT_SERVICES",
    owners: latestWho,
    tags: [],
    myId,
    rows: (query.data?.byPerson ?? []).map((r) => ({
      owner: { id: r.person.id, name: r.person.name, isActive: r.person.active },
      tags: [],
    })),
  });
  const fields = {
    who: listFieldHandlers(setParams, "who", {
      accept: isUuid,
      onPick: (id, label) => names.pick("owner", id, label),
    }),
    service: listFieldHandlers(setParams, "service", { accept: isUuid }),
  };
  const chips: FilterChip[] = [
    ...listFilterChips({
      key: "who",
      label: "Who does it",
      values: latestWho,
      nameOf: names.ownerName,
      ...fields.who,
    }),
    ...listFilterChips({
      key: "service",
      label: "Service",
      values: latestServices,
      nameOf: serviceName,
      ...fields.service,
    }),
  ];
  const activeCount = (latestWho.length > 0 ? 1 : 0) + (latestServices.length > 0 ? 1 : 0);
  const hasFields = showWhoFilter || canCatalog;

  return (
    <div className="flex flex-col gap-4 md:gap-6">
      <ReportToolbar
        period={period}
        today={today}
        periodError={clientError ?? periodMessageFrom(query.error)}
        onPeriodChange={(next) => setParams(periodParams(next, today))}
        fields={
          hasFields ? (
            <>
              {showWhoFilter ? (
                <OwnerFilterSelect
                  module="CLIENT_SERVICES"
                  label="Who does it"
                  selected={latestWho}
                  myId={myId}
                  nameOf={names.ownerName}
                  onToggle={fields.who.onToggle}
                  onClear={fields.who.onClear}
                />
              ) : null}
              {canCatalog ? (
                <MultiFilterSelect
                  label="Service"
                  allLabel="All services"
                  options={(catalog.data?.items ?? [])
                    .filter((s) => !s.archivedAt)
                    .map((s) => ({ value: s.id, label: s.name }))}
                  selected={latestServices}
                  nameOf={serviceName}
                  onToggle={fields.service.onToggle}
                  onClear={fields.service.onClear}
                />
              ) : null}
            </>
          ) : null
        }
        activeCount={activeCount}
        chips={chips}
        onClearAll={() => setParams(CLEAR)}
        reach={query.data?.reach ?? reach}
      />
      {clientError ? null : (
        <ReportStatus query={query} loadingLabel="Loading the service work report">
          {(report) => <ServiceBody report={report} period={period} serviceIds={services} args={args} />}
        </ReportStatus>
      )}
    </div>
  );
}

function ServiceBody({
  report,
  period,
  serviceIds,
  args,
}: {
  report: ServiceWorkReport;
  period: { from: string; to: string };
  serviceIds: string[];
  args: ReportExportArgs;
}) {
  const links = serviceLinks(period, report.links, serviceIds);
  return (
    <>
      <ReportInexactNote show={!report.links.exact} />
      <ReportStatRow cards={serviceStatCards(report, period, serviceIds)} />
      <ReportPanel
        id="report-work-months"
        title="By month"
        actions={
          <ReportTableDownload
            tab="service-work"
            table="months"
            title="Service work by month"
            args={args}
          />
        }
      >
        <ServiceWorkChart
          months={report.months}
          linkFor={(month, outcome) =>
            serviceLinks(monthInPeriod(month, period), report.links, serviceIds).open({ outcome })
          }
        />
      </ReportPanel>
      <div className="grid gap-4 md:gap-6 xl:grid-cols-2">
        <ReportPanel
          id="report-by-service"
          title="By service"
          actions={
            <ReportTableDownload
              tab="service-work"
              table="by-service"
              title="Service work by service"
              args={args}
            />
          }
        >
          <ServiceOutcomeTable
            nameHeader="Service"
            emptyText="No service work due in this period."
            rows={report.byService.map((row) => ({
              id: row.service.id,
              name: row.service.name,
              ...row,
            }))}
            linkFor={(id, outcome) => links.open({ outcome, service: id })}
          />
        </ReportPanel>
        {report.reach === "OWN" ? null : (
          <ReportPanel
            id="report-by-person"
            title="By person"
            actions={
              <ReportTableDownload
                tab="service-work"
                table="by-person"
                title="Service work by person"
                args={args}
              />
            }
          >
            <ServiceOutcomeTable
              nameHeader="Person"
              emptyText="No service work due in this period."
              rows={report.byPerson.map((row) => ({
                id: row.person.id,
                name: row.person.name,
                inactive: !row.person.active,
                ...row,
              }))}
              linkFor={(id, outcome) => links.open({ outcome, person: id })}
            />
          </ReportPanel>
        )}
      </div>
    </>
  );
}
