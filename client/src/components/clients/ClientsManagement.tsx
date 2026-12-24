"use client";

import { useEffect, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Collapsible } from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ClientFilterChips,
  ClientFilterPanel,
  countClientFilters,
  readClientFilters,
  CLIENT_MAX_SEARCH,
  CLIENT_DEFAULT_SORT,
  parseClientSort,
  clientListApiParams,
} from "@/components/clients/ClientFilters";
import {
  CLIENT_COLUMNS,
  CLIENT_COLUMN_KEYS,
  ClientTable,
} from "@/components/clients/ClientTable";
import { ColumnsMenu } from "@/components/common/ColumnsMenu";
import { FilterPanelTrigger } from "@/components/common/FilterPanel";
import {
  ListPagination,
  PAGE_SIZE_OPTIONS,
} from "@/components/common/ListPagination";
import { ExportButton } from "@/components/common/ExportButton";
import { ExportDialog } from "@/components/common/ExportDialog";
import { ListToolbar } from "@/components/common/ListToolbar";
import { useClientsExportConfig } from "@/components/clients/client-export";
import { useExportDialog } from "@/hooks/useExportDialog";
import { ListPageLayout } from "@/components/layout/ListPageLayout";
import { useColumnVisibility } from "@/hooks/useColumnVisibility";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { usePermission } from "@/hooks/usePermission";
import { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import { parsePage, useUrlQuery } from "@/hooks/useUrlQuery";
import { useGetMeQuery } from "@/store/api/authApi";
import { useListClientsQuery } from "@/store/api/clientsApi";
import type { ListClientsParams } from "@/types";

const DEFAULT_PAGE_SIZE = 25;
function parseSize(value: string | null): number {
  const n = Number(value);
  return PAGE_SIZE_OPTIONS.some((o) => o === n) ? n : DEFAULT_PAGE_SIZE;
}

/**
 * The Clients page: companies that are set up or being set up. Read-only; clients are made from a
 * deal with an accepted quotation. Search, filters, sort and page live in the URL.
 */
export function ClientsManagement() {
  const { searchParams, latestParams, setParams } = useUrlQuery();
  const { data: me } = useGetMeQuery();
  const exportDialog = useExportDialog();
  const exportConfig = useClientsExportConfig();
  // The server shows prices only to readers who may see both billing and deals.
  const canBilling = usePermission("BILLING", "view");
  const canDeals = usePermission("DEALS", "view");
  const canViewBilling = canBilling && canDeals;

  const urlSearch = (searchParams.get("q") ?? "").slice(0, CLIENT_MAX_SEARCH);
  const filters = readClientFilters(searchParams);
  const filterValues = readClientFilters(latestParams);
  const sort = parseClientSort(searchParams.get("sort"));
  const pageSize = parseSize(searchParams.get("size"));
  const page = parsePage(searchParams.get("page"));

  const [searchText, setSearchText] = useState(urlSearch);
  const debouncedSearch = useDebouncedValue(
    searchText.trim().slice(0, CLIENT_MAX_SEARCH),
    300,
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  const columns = useColumnVisibility(
    "vista.clients.columns",
    CLIENT_COLUMN_KEYS,
  );

  // Sync the box from the URL on Back/Forward (not while the user is typing).
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch);
  if (prevUrlSearch !== urlSearch) {
    setPrevUrlSearch(urlSearch);
    const typing =
      typeof document !== "undefined" &&
      document.activeElement?.id === "client-search";
    if (!typing && searchText.trim() !== urlSearch) setSearchText(urlSearch);
  }

  useEffect(() => {
    if (debouncedSearch !== searchText.trim().slice(0, CLIENT_MAX_SEARCH)) return;
    if (debouncedSearch !== urlSearch) setParams({ q: debouncedSearch || null });
    // Only react to the typed value, not to URL changes made elsewhere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const params: ListClientsParams = {
    page,
    limit: pageSize,
    ...clientListApiParams(filters, urlSearch, sort, canViewBilling),
  };

  const { data, currentData, isLoading, isError, isFetching, refetch } =
    useListClientsQuery(params);

  // A page past the end: go to the last valid page.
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

  const scope = me?.isSuperAdmin ? "COMPANY" : me?.permissions.ACCOUNTS?.scope;
  const showOwnerFilter = scope !== undefined && scope !== "OWN";
  const myId = me?.user.id;

  const rows = (data?.items ?? []).map((row) => ({
    owner: { ...row.owner, isActive: true },
    tags: [],
  }));
  const names = useSelectedFilterNames({
    module: "ACCOUNTS",
    owners: filterValues.owners,
    tags: [],
    myId,
    rows,
  });
  const clearFilters = () =>
    setParams({ status: null, owner: null, billing: null });
  const filtered = Boolean(urlSearch || countClientFilters(filters) > 0);

  const toolbar = (
    <>
      <p className="px-4 pt-2.5 text-sm text-muted-foreground lg:px-6">
        Companies you bill. Prospects are under Companies.
      </p>
      <Collapsible open={filtersOpen} onOpenChange={setFiltersOpen}>
        <div className="px-4 py-2.5 lg:px-6">
          <ListToolbar
            search={{
              id: "client-search",
              label: "Search clients",
              placeholder: "Search name or TRN",
              value: searchText,
              onChange: setSearchText,
            }}
            refreshLabel="Refresh clients"
            onRefresh={() => void refetch()}
            isRefreshing={isFetching}
          >
            <FilterPanelTrigger
              activeCount={countClientFilters(filterValues)}
            />
            <ColumnsMenu
              columns={CLIENT_COLUMNS.filter(
                (c) => canViewBilling || c.key !== "billing",
              )}
              isVisible={columns.isVisible}
              onToggle={columns.setVisible}
              onReset={columns.reset}
              isDefault={columns.isDefault}
            />
            <ExportButton
              module="ACCOUNTS"
              disabled={!data || data.total === 0}
              onClick={() => exportDialog.show()}
            />
          </ListToolbar>
        </div>
        <ClientFilterPanel
          values={filterValues}
          names={names}
          showOwnerFilter={showOwnerFilter}
          showBillingFilter={canViewBilling}
          myId={myId}
          total={data?.total}
          isUpdating={isFetching}
          setParams={setParams}
          onClearAll={clearFilters}
        />
      </Collapsible>
      {filtersOpen ? null : (
        <ClientFilterChips
          values={filterValues}
          names={names}
          setParams={setParams}
          onClearAll={clearFilters}
          className="border-t border-border/60 px-4 py-2 lg:px-6"
        />
      )}
    </>
  );

  const footer =
    !isLoading && !isError && data ? (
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

  return (
    <ListPageLayout toolbar={toolbar} footer={footer} stickyToolbar>
      {isLoading || (pastEnd && !isError) ? (
        <div
          aria-busy="true"
          aria-label="Loading clients"
          className="flex flex-col gap-2 p-4 lg:p-6"
        >
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      ) : isError ? (
        <div className="flex flex-col gap-3 p-4 lg:p-6">
          <Alert variant="destructive">
            <AlertTitle>Clients could not be loaded</AlertTitle>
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
      ) : data && data.items.length === 0 ? (
        <div className="p-4 lg:p-6">
          <div className="flex flex-col items-start gap-3 rounded-xl bg-muted/40 p-6">
            <p className="text-sm text-muted-foreground">
              {filtered
                ? "No clients match these filters."
                : "No clients yet. A company shows here once it is set up from a deal with an accepted quotation."}
            </p>
            {filtered ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearchText("");
                  setParams({
                    q: null,
                    status: null,
                    owner: null,
                    billing: null,
                  });
                }}
              >
                Clear filters
              </Button>
            ) : null}
          </div>
        </div>
      ) : data ? (
        <ClientTable
          clients={data.items}
          sort={sort}
          onSort={(next) => setParams({ sort: next === CLIENT_DEFAULT_SORT ? null : next })}
          isVisible={columns.isVisible}
          showBilling={canViewBilling}
        />
      ) : null}
      <ExportDialog
        config={exportConfig}
        open={exportDialog.open}
        onOpenChange={exportDialog.onOpenChange}
        pageParams={searchParams}
      />
    </ListPageLayout>
  );
}
