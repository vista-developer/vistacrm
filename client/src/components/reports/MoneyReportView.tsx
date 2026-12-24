"use client";

import { listFilterChips, type FilterChip } from "@/components/common/ActiveFilterChips";
import { OwnerFilterSelect } from "@/components/common/OwnerFilterSelect";
import { MoneyBars } from "@/components/dashboard/MoneyBars";
import { RankCard } from "@/components/dashboard/RankCard";
import { TopClientsList, TopStaffList } from "@/components/dashboard/RankLists";
import { AgeingChart } from "@/components/reports/AgeingChart";
import { ReportToolbar } from "@/components/reports/ReportFilters";
import {
  periodMessageFrom,
  ReportInexactNote,
  ReportPanel,
  ReportStatRow,
  ReportStatus,
} from "@/components/reports/ReportParts";
import { WhoOwesMost } from "@/components/reports/WhoOwesMost";
import {
  ReportTableDownload,
  type ReportExportArgs,
} from "@/components/reports/ReportTableDownload";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import { useUrlQuery } from "@/hooks/useUrlQuery";
import {
  isUuid,
  joinListParam,
  listFieldHandlers,
  parseListParam,
} from "@/lib/list-params";
import {
  monthInPeriod,
  moneyCurrency,
  moneyLinks,
  moneyStatCards,
  periodError,
  periodParams,
  periodText,
  reachOf,
  readPeriod,
} from "@/lib/reports";
import { useGetMeQuery } from "@/store/api/authApi";
import { useGetMoneyReportQuery } from "@/store/api/reportsApi";
import type { MoneyReport } from "@/types";

const CLEAR = { owner: null };
const isCurrency = (value: string) => /^[A-Z]{3}$/.test(value);

/**
 * The Money tab: received, invoiced, still to pay and late; money by month; receivables ageing
 * and who owes most (both today); top clients and top staff by money received. One currency is
 * shown at a time (the `currency` key in the address), never added across currencies.
 */
export function MoneyReportView() {
  const { searchParams, latestParams, setParams } = useUrlQuery();
  const { data: me } = useGetMeQuery();
  const today = useCompanyToday();
  const myId = me?.user.id;

  const period = readPeriod(searchParams, today);
  const clientError = periodError(period);
  const reach = reachOf(me, ["BILLING", "DEALS"]);
  const showOwnerFilter = reach !== undefined && reach !== "OWN";
  const owners = showOwnerFilter ? parseListParam(searchParams.get("owner"), isUuid) : [];
  const latestOwners = showOwnerFilter ? parseListParam(latestParams.get("owner"), isUuid) : [];
  const chosen = parseListParam(searchParams.get("currency"), isCurrency)[0] ?? null;

  const args = { from: period.from, to: period.to, ownerIds: joinListParam(owners) };
  const query = useGetMoneyReportQuery(
    args,
    { skip: clientError !== null || !me, refetchOnMountOrArgChange: true },
  );

  const names = useSelectedFilterNames({
    module: "BILLING",
    owners: latestOwners,
    tags: [],
    myId,
    rows: (query.data?.topStaff.byCurrency ?? []).flatMap((g) =>
      g.rows.map((r) => ({
        owner: { id: r.owner.id, name: r.owner.name, isActive: r.owner.active },
        tags: [],
      })),
    ),
  });
  const owner = listFieldHandlers(setParams, "owner", {
    accept: isUuid,
    onPick: (id, label) => names.pick("owner", id, label),
  });
  const chips: FilterChip[] = listFilterChips({
    key: "owner",
    label: "Deal owner",
    values: latestOwners,
    nameOf: names.ownerName,
    ...owner,
  });

  return (
    <div className="flex flex-col gap-4 md:gap-6">
      <ReportToolbar
        period={period}
        today={today}
        periodError={clientError ?? periodMessageFrom(query.error)}
        onPeriodChange={(next) => setParams(periodParams(next, today))}
        fields={
          showOwnerFilter ? (
            <OwnerFilterSelect
              module="BILLING"
              label="Deal owner"
              selected={latestOwners}
              myId={myId}
              nameOf={names.ownerName}
              onToggle={owner.onToggle}
              onClear={owner.onClear}
            />
          ) : null
        }
        activeCount={latestOwners.length > 0 ? 1 : 0}
        chips={chips}
        onClearAll={() => setParams(CLEAR)}
        reach={query.data?.reach ?? reach}
      />
      {clientError ? null : (
        <ReportStatus query={query} loadingLabel="Loading the money report">
          {(report) => (
            <MoneyBody
              report={report}
              period={period}
              args={args}
              chosen={chosen}
              onCurrency={(code) => setParams({ currency: code })}
            />
          )}
        </ReportStatus>
      )}
    </div>
  );
}

function MoneyBody({
  report,
  period,
  args,
  chosen,
  onCurrency,
}: {
  report: MoneyReport;
  period: { from: string; to: string };
  args: ReportExportArgs;
  chosen: string | null;
  onCurrency: (code: string) => void;
}) {
  const currency = moneyCurrency(report, chosen);
  const links = moneyLinks(period, report.links);
  const owed = report.receivables.byCurrency.find((r) => r.currency === currency);
  const owing = report.receivables.topOwing.find((o) => o.currency === currency);
  const clients = report.topClients.find((c) => c.currency === currency);
  const staff = report.topStaff.byCurrency.find((s) => s.currency === currency);
  const previous = periodText({
    from: report.topStaff.previousFrom,
    to: report.topStaff.previousTo,
  });

  return (
    <>
      <ReportInexactNote show={!report.links.exact} />
      <ReportStatRow cards={moneyStatCards(report, currency, period)} />
      {report.testPaymentsLeftOut > 0 ? (
        <p className="text-sm text-muted-foreground">
          {report.testPaymentsLeftOut} test{" "}
          {report.testPaymentsLeftOut === 1 ? "payment is" : "payments are"} left out of these
          figures.
        </p>
      ) : null}
      <ReportPanel
        id="report-money-months"
        title="Money by month"
        actions={
          <ReportTableDownload
            tab="money"
            table="months"
            title="Money by month"
            args={args}
          />
        }
      >
        <MoneyBars
          idPrefix="report-money"
          months={report.months}
          currencies={report.currencies}
          companyCurrency={report.companyCurrency}
          currency={currency}
          onCurrencyChange={onCurrency}
          emptyText="No money received or invoiced in this period."
          caption={(code) =>
            `Money received and invoiced by month, in ${code}. The last bar is the month so far when the period reaches today.`
          }
          linkFor={{
            received: (month, code) => links.received(code, monthInPeriod(month, period)),
            invoiced: (month, code) => links.invoiced(code, monthInPeriod(month, period)),
          }}
        />
      </ReportPanel>
      <div className="grid gap-4 md:gap-6 xl:grid-cols-2">
        <ReportPanel
          id="report-ageing"
          title="Receivables ageing"
          note="What is still to pay today. The period does not apply."
          actions={
            <ReportTableDownload
              tab="money"
              table="receivables"
              title="Receivables ageing"
              args={args}
            />
          }
        >
          <AgeingChart group={owed} linkFor={links.bucket} />
        </ReportPanel>
        <ReportPanel
          id="report-owing"
          title="Who owes most"
          note={`In ${currency}, today. Late first.`}
        >
          <WhoOwesMost group={owing} currency={currency} hrefFor={links.owing} />
        </ReportPanel>
      </div>
      <div className="grid items-stretch gap-4 md:gap-6 xl:grid-cols-2">
        <RankCard
          id="report-top-clients"
          title="Top clients"
          controls={
            <>
              <p className="text-sm text-muted-foreground">
                Money received in {currency}, {periodText(period)}.
              </p>
              <span className="ms-auto">
                <ReportTableDownload
                  tab="money"
                  table="top-clients"
                  title="Top clients"
                  args={args}
                />
              </span>
            </>
          }
          state={!clients || clients.rows.length === 0 ? "empty" : "ready"}
          empty="No money received in this period."
          onRetry={() => undefined}
          retrying={false}
        >
          {clients ? (
            <TopClientsList
              rows={clients.rows}
              currency={currency}
              hrefFor={(accountId) => links.topClient(accountId, currency)}
            />
          ) : null}
        </RankCard>
        <RankCard
          id="report-top-staff"
          title="Top staff"
          controls={
            <>
              <p className="text-sm text-muted-foreground">
                Money received on their deals in {currency}, compared with {previous}.
              </p>
              <span className="ms-auto">
                <ReportTableDownload
                  tab="money"
                  table="top-staff"
                  title="Top staff"
                  args={args}
                />
              </span>
            </>
          }
          state={!staff || staff.rows.length === 0 ? "empty" : "ready"}
          empty="No money received in this period."
          onRetry={() => undefined}
          retrying={false}
        >
          {staff ? (
            <TopStaffList
              rows={staff.rows}
              currency={currency}
              phrase={(pct) =>
                pct === null
                  ? "Nothing received before"
                  : pct === 0
                    ? "The same as before"
                    : pct > 0
                      ? `${pct}% more than before`
                      : `${Math.abs(pct)}% less than before`
              }
              hrefFor={(ownerId) => links.topStaff(ownerId, currency)}
            />
          ) : null}
        </RankCard>
      </div>
    </>
  );
}
