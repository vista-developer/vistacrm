"use client";

import { useEffect, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Collapsible } from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { FilterPanelTrigger } from "@/components/common/FilterPanel";
import {
  ListPagination,
  PAGE_SIZE_OPTIONS,
} from "@/components/common/ListPagination";
import { ExportButton } from "@/components/common/ExportButton";
import { ExportDialog } from "@/components/common/ExportDialog";
import { ListToolbar } from "@/components/common/ListToolbar";
import { useProformasExportConfig } from "@/components/proformas/proforma-export";
import { useExportDialog } from "@/hooks/useExportDialog";
import { ListPageLayout } from "@/components/layout/ListPageLayout";
import {
  ProformaFilterChips,
  ProformaFilterPanel,
  countActiveProformaFilters,
  readProformaFilters,
  PROFORMA_MAX_SEARCH,
  PROFORMA_DEFAULT_SORT,
  parseProformaSort,
  proformaListApiParams,
} from "@/components/proformas/ProformaFilters";
import { ProformaTable } from "@/components/proformas/ProformaTable";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import { parsePage, useUrlQuery } from "@/hooks/useUrlQuery";
import { useGetMeQuery } from "@/store/api/authApi";
import { useListProformasQuery } from "@/store/api/proformasApi";
import type { ListProformasParams } from "@/types";

const DEFAULT_PAGE_SIZE = 25;

function parseSize(value: string | null): number {
  const n = Number(value);
  return PAGE_SIZE_OPTIONS.some((o) => o === n) ? n : DEFAULT_PAGE_SIZE;
}

const CLEAR_FILTERS = {
  status: null,
  owner: null,
};

/** `/proformas`: every proforma in the reader's scope. Proformas start from a deal, so there is no Add button. */
export function ProformasManagement() {
  const { searchParams, latestParams, setParams } = useUrlQuery();
  const { data: me } = useGetMeQuery();
  const exportDialog = useExportDialog();
  const exportConfig = useProformasExportConfig();

  const scope = me?.isSuperAdmin ? "COMPANY" : me?.permissions.PROFORMAS?.scope;
  const showOwnerFilter = scope !== undefined && scope !== "OWN";
  const myId = me?.user.id;

  const urlSearch = (searchParams.get("q") ?? "").slice(0, PROFORMA_MAX_SEARCH);
  // The query uses committed values; the filter panel uses the latest ones, so ticks show at once.
  const filters = readProformaFilters(searchParams, showOwnerFilter);
  const filterValues = readProformaFilters(latestParams, showOwnerFilter);
  const sort = parseProformaSort(searchParams.get("sort"));
  const pageSize = parseSize(searchParams.get("size"));
  const page = parsePage(searchParams.get("page"));

  const [searchText, setSearchText] = useState(urlSearch);
  const debouncedSearch = useDebouncedValue(
    searchText.trim().slice(0, PROFORMA_MAX_SEARCH),
    300,
  );
  const [filtersOpen, setFiltersOpen] = useState(false);

  // Sync the box from the URL on Back/Forward (not while the user is typing).
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch);
  if (prevUrlSearch !== urlSearch) {
    setPrevUrlSearch(urlSearch);
    const typing =
      typeof document !== "undefined" &&
      document.activeElement?.id === "proforma-search";
    if (!typing && searchText.trim() !== urlSearch) setSearchText(urlSearch);
  }

  // Push the debounced search into the URL.
  useEffect(() => {
    if (debouncedSearch !== searchText.trim().slice(0, PROFORMA_MAX_SEARCH)) return;
    if (debouncedSearch !== urlSearch) setParams({ q: debouncedSearch || null });
    // Only react to the typed value, not to URL changes made elsewhere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const params: ListProformasParams = {
    page,
    limit: pageSize,
    ...proformaListApiParams(filters, urlSearch, sort),
  };
  const { data, currentData, isLoading, isError, isFetching, refetch } =
    useListProformasQuery(params);

  // A page past the end (?page=9): go to the last valid page.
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
    module: "PROFORMAS",
    owners: filterValues.owners,
    tags: [],
    myId,
    rows: (data?.items ?? []).map((q) => ({
      owner: { id: q.deal.ownerId, name: q.deal.ownerName, isActive: true },
      tags: [],
    })),
  });

  const filtered = Boolean(urlSearch || countActiveProformaFilters(filters) > 0);
  const clearFilters = () => setParams(CLEAR_FILTERS);

  const toolbar = (
    <>
      <Collapsible open={filtersOpen} onOpenChange={setFiltersOpen}>
        <div className="px-4 py-2.5 lg:px-6">
          <ListToolbar
            search={{
              id: "proforma-search",
              label: "Search proformas",
              placeholder: "Search number, deal or company",
              value: searchText,
              onChange: setSearchText,
            }}
            refreshLabel="Refresh proformas"
            onRefresh={() => void refetch()}
            isRefreshing={isFetching}
          >
            <FilterPanelTrigger
              activeCount={countActiveProformaFilters(filterValues)}
            />
            <ExportButton
              module="PROFORMAS"
              disabled={!data || data.total === 0}
              onClick={() => exportDialog.show()}
            />
          </ListToolbar>
        </div>
        <ProformaFilterPanel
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
        <ProformaFilterChips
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
        aria-label="Loading proformas"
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
          <AlertTitle>Proformas could not be loaded</AlertTitle>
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
              ? "No proformas match these filters"
              : "No proformas yet. Create one from a deal's Proformas tab."}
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
              <AlertTitle>Proformas could not be refreshed</AlertTitle>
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
        <ProformaTable
          proformas={data.items}
          sort={sort}
          onSort={(next) =>
            setParams({ sort: next === PROFORMA_DEFAULT_SORT ? null : next })
          }
        />
      </>
    );
  } else {
    content = null;
  }

  return (
    <ListPageLayout toolbar={toolbar} footer={footer} stickyToolbar>
      {content}
      <ExportDialog
        config={exportConfig}
        open={exportDialog.open}
        onOpenChange={exportDialog.onOpenChange}
        pageParams={searchParams}
      />
    </ListPageLayout>
  );
}
