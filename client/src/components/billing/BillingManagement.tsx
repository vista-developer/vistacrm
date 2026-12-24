"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Collapsible } from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import {
  BillingFilterChips,
  BillingFilterPanel,
  countBillingFilters,
  readBillingFilters,
  BILLING_MAX_SEARCH,
  BILLING_DEFAULT_SORT,
  parseBillingSort,
  billingSummaryApiParams,
  billingListApiParams,
} from "@/components/billing/BillingFilters";
import {
  BillingCycleTable,
} from "@/components/billing/BillingCycleTable";
import { BillingCycleSheet } from "@/components/billing/BillingCycleSheet";
import { ReceivablesStrip } from "@/components/billing/ReceivablesStrip";
import { WaitingPaymentsAlert } from "@/components/billing/WaitingPaymentsAlert";
import { FilterPanelTrigger } from "@/components/common/FilterPanel";
import {
  ListPagination,
  PAGE_SIZE_OPTIONS,
} from "@/components/common/ListPagination";
import { ExportButton } from "@/components/common/ExportButton";
import { ExportDialog } from "@/components/common/ExportDialog";
import { ListToolbar } from "@/components/common/ListToolbar";
import { useBillingExportConfig } from "@/components/billing/billing-export";
import { useExportDialog } from "@/hooks/useExportDialog";
import { ListPageLayout } from "@/components/layout/ListPageLayout";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import { parsePage, useUrlQuery } from "@/hooks/useUrlQuery";
import { useGetMeQuery } from "@/store/api/authApi";
import {
  useGetReceivablesSummaryQuery,
  useListBillingCyclesQuery,
} from "@/store/api/billingApi";
import type { ListBillingCyclesParams } from "@/types";

const DEFAULT_PAGE_SIZE = 25;

function parseSize(value: string | null): number {
  const n = Number(value);
  return PAGE_SIZE_OPTIONS.some((o) => o === n) ? n : DEFAULT_PAGE_SIZE;
}

const CLEAR_FILTERS = {
  status: null,
  due: null,
  owner: null,
  billing: null,
  tax: null,
  currency: null,
  company: null,
};

/**
 * `/billing`: every billing period in the reader's scope, with what is still to pay, overdue and
 * due soon per currency. A period opens in a sheet. Search, filters, sort and page live in the URL.
 */
export function BillingManagement() {
  const { searchParams, latestParams, setParams } = useUrlQuery();
  const { data: me } = useGetMeQuery();
  const exportDialog = useExportDialog();
  const exportConfig = useBillingExportConfig();

  const scope = me?.isSuperAdmin ? "COMPANY" : me?.permissions.BILLING?.scope;
  const showOwnerFilter = scope !== undefined && scope !== "OWN";
  const myId = me?.user.id;

  const urlSearch = (searchParams.get("q") ?? "").slice(0, BILLING_MAX_SEARCH);
  const filters = readBillingFilters(searchParams, showOwnerFilter);
  const filterValues = readBillingFilters(latestParams, showOwnerFilter);
  const sort = parseBillingSort(searchParams.get("sort"));
  const pageSize = parseSize(searchParams.get("size"));
  const page = parsePage(searchParams.get("page"));

  const [searchText, setSearchText] = useState(urlSearch);
  const debouncedSearch = useDebouncedValue(
    searchText.trim().slice(0, BILLING_MAX_SEARCH),
    300,
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  // A period opens from a row, or from a link such as /billing?cycle={id} (the reminder message).
  const cycleParam = searchParams.get("cycle");
  const [openCycle, setOpenCycle] = useState<string | null>(cycleParam);
  const [prevCycleParam, setPrevCycleParam] = useState(cycleParam);
  if (prevCycleParam !== cycleParam) {
    setPrevCycleParam(cycleParam);
    if (cycleParam) setOpenCycle(cycleParam);
  }

  // Sync the box from the URL on Back/Forward (not while the user is typing).
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch);
  if (prevUrlSearch !== urlSearch) {
    setPrevUrlSearch(urlSearch);
    const typing =
      typeof document !== "undefined" &&
      document.activeElement?.id === "billing-search";
    if (!typing && searchText.trim() !== urlSearch) setSearchText(urlSearch);
  }

  useEffect(() => {
    if (debouncedSearch !== searchText.trim().slice(0, BILLING_MAX_SEARCH)) return;
    if (debouncedSearch !== urlSearch) setParams({ q: debouncedSearch || null });
    // Only react to the typed value, not to URL changes made elsewhere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const apiFilters = billingSummaryApiParams(filters, urlSearch);
  const params: ListBillingCyclesParams = {
    page,
    limit: pageSize,
    ...billingListApiParams(filters, urlSearch, sort),
  };
  const { data, currentData, isLoading, isError, isFetching, refetch } =
    useListBillingCyclesQuery(params);
  const summary = useGetReceivablesSummaryQuery(apiFilters);

  const pastEnd = Boolean(
    currentData && currentData.items.length === 0 && currentData.total > 0,
  );
  const lastPage = currentData
    ? Math.max(1, Math.ceil(currentData.total / currentData.limit))
    : 1;
  useEffect(() => {
    if (pastEnd && !isFetching) {
      setParams({ page: lastPage > 1 ? String(lastPage) : null });
    }
  }, [pastEnd, isFetching, lastPage, setParams]);

  const names = useSelectedFilterNames({
    module: "BILLING",
    owners: filterValues.owners,
    tags: [],
    myId,
    rows: (data?.items ?? []).map((c) => ({
      owner: { ...c.deal.owner, isActive: true },
      tags: [],
    })),
  });

  // A company is chosen from a report's link, not a picker: its chip names it from the rows.
  const companyName = (id: string): string =>
    data?.items.find((c) => c.client.id === id)?.client.name ??
    (filterValues.companies.length === 1 ? "1 company" : "A company");

  const filtered = Boolean(urlSearch || countBillingFilters(filters) > 0);
  const clearFilters = () => setParams(CLEAR_FILTERS);

  const toolbar = (
    <>
      <Collapsible open={filtersOpen} onOpenChange={setFiltersOpen}>
        <div className="px-4 py-2.5 lg:px-6">
          <ListToolbar
            search={{
              id: "billing-search",
              label: "Search billing periods",
              placeholder: "Search company, deal or invoice number",
              value: searchText,
              onChange: setSearchText,
            }}
            refreshLabel="Refresh billing periods"
            onRefresh={() => {
              void refetch();
              void summary.refetch();
            }}
            isRefreshing={isFetching}
            actions={
              <>
                <Button
                  variant="outline"
                  className="max-md:h-11"
                  nativeButton={false}
                  render={<Link href="/billing/payments" />}
                >
                  Payments received
                </Button>
                <Button
                  variant="outline"
                  className="max-md:h-11"
                  nativeButton={false}
                  render={<Link href="/billing/tax-invoices" />}
                >
                  Tax invoices
                </Button>
              </>
            }
          >
            <FilterPanelTrigger activeCount={countBillingFilters(filterValues)} />
            <ExportButton
              module="BILLING"
              disabled={!data || data.total === 0}
              onClick={() => exportDialog.show()}
            />
          </ListToolbar>
        </div>
        <BillingFilterPanel
          values={filterValues}
          names={names}
          showOwnerFilter={showOwnerFilter}
          myId={myId}
          total={data?.total}
          isUpdating={isFetching}
          setParams={setParams}
          onClearAll={clearFilters}
        />
      </Collapsible>
      {filtersOpen ? null : (
        <BillingFilterChips
          values={filterValues}
          names={names}
          setParams={setParams}
          onClearAll={clearFilters}
          companyName={companyName}
          className="border-t border-border/60 px-4 py-2 lg:px-6"
        />
      )}
    </>
  );

  const footer =
    !isLoading && data ? (
      <ListPagination
        page={data.page}
        limit={data.limit}
        total={data.total}
        isFetching={isFetching}
        onLimitChange={(next) =>
          setParams({ size: next === DEFAULT_PAGE_SIZE ? null : String(next) })
        }
        onPageChange={(next) =>
          setParams({ page: next > 1 ? String(next) : null })
        }
      />
    ) : null;

  let content;
  if (isLoading || (pastEnd && !isError)) {
    content = (
      <div
        aria-busy="true"
        aria-label="Loading billing periods"
        className="flex flex-col gap-2 p-4 lg:p-6"
      >
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  } else if (isError && !data) {
    content = (
      <div className="flex flex-col gap-3 p-4 lg:p-6">
        <Alert variant="destructive">
          <AlertTitle>Billing periods could not be loaded</AlertTitle>
          <AlertDescription>Something went wrong. Try again.</AlertDescription>
        </Alert>
        <div>
          <Button
            variant="secondary"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            Retry
          </Button>
        </div>
      </div>
    );
  } else if (data && data.items.length === 0) {
    content = (
      <div className="p-4 lg:p-6">
        <div className="flex flex-col items-start gap-3 py-6">
          <p className="text-sm text-muted-foreground">
            {filtered
              ? "No periods match these filters"
              : "No billing periods yet. A period appears when a client is set up from a deal."}
          </p>
          {filtered ? (
            <Button
              variant="secondary"
              onClick={() => {
                setSearchText("");
                setParams({ q: null, ...CLEAR_FILTERS });
              }}
            >
              Clear filters
            </Button>
          ) : null}
        </div>
      </div>
    );
  } else if (data) {
    content = (
      <>
        {isError ? (
          <div className="px-4 pt-3 lg:px-6">
            <Alert variant="destructive">
              <AlertTitle>Billing periods could not be refreshed</AlertTitle>
              <AlertDescription className="flex flex-wrap items-center gap-3">
                The list below may be out of date.
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void refetch()}
                  disabled={isFetching}
                >
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          </div>
        ) : null}
        <BillingCycleTable
          cycles={data.items}
          sort={sort}
          onSort={(next) =>
            setParams({ sort: next === BILLING_DEFAULT_SORT ? null : next })
          }
          onOpen={setOpenCycle}
        />
      </>
    );
  } else {
    content = null;
  }

  return (
    <ListPageLayout toolbar={toolbar} footer={footer} stickyToolbar>
      <ReceivablesStrip
        summary={summary.data}
        isLoading={summary.isLoading}
        isError={summary.isError && !summary.data}
      />
      <WaitingPaymentsAlert />
      {content}
      <BillingCycleSheet
        cycleId={openCycle}
        onClose={() => {
          setOpenCycle(null);
          // Take the link out of the address so Back and a refresh do not open it again.
          if (cycleParam) setParams({ cycle: null, page: page > 1 ? String(page) : null });
        }}
      />
      <ExportDialog
        config={exportConfig}
        open={exportDialog.open}
        onOpenChange={exportDialog.onOpenChange}
        pageParams={searchParams}
      />
    </ListPageLayout>
  );
}
