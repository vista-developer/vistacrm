"use client";

import { useEffect, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Collapsible } from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { ColumnsMenu } from "@/components/common/ColumnsMenu";
import { FilterPanelTrigger } from "@/components/common/FilterPanel";
import {
  ListPagination,
  PAGE_SIZE_OPTIONS,
} from "@/components/common/ListPagination";
import { ExportButton } from "@/components/common/ExportButton";
import { ExportDialog } from "@/components/common/ExportDialog";
import { ListToolbar } from "@/components/common/ListToolbar";
import { FOLLOW_UPS_EXPORT_CONFIG } from "@/components/follow-ups/follow-up-export";
import { useExportDialog } from "@/hooks/useExportDialog";
import {
  chooseFollowUpView,
  countActiveFilters,
  FollowUpFilterChips,
  FollowUpFilterPanel,
  readFollowUpFilters,
  FOLLOW_UP_MAX_SEARCH,
  defaultFollowUpSort,
  parseFollowUpSort,
  followUpListApiParams,
} from "@/components/follow-ups/FollowUpFilters";
import {
  FOLLOW_UP_COLUMN_KEYS,
  FOLLOW_UP_COLUMNS,
  FOLLOW_UP_HIDDEN_OWN,
  FOLLOW_UP_HIDDEN_WIDE,
  FollowUpTable,
} from "@/components/follow-ups/FollowUpTable";
import { useFollowUpDialogs } from "@/components/follow-ups/useFollowUpDialogs";
import { ListPageLayout } from "@/components/layout/ListPageLayout";
import { useColumnVisibility } from "@/hooks/useColumnVisibility";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import { parsePage, useUrlQuery } from "@/hooks/useUrlQuery";
import { useGetMeQuery } from "@/store/api/authApi";
import { useListFollowUpsQuery } from "@/store/api/followUpsApi";
import type {
  FollowUpView,
  ListFollowUpsParams,
} from "@/types";

const DEFAULT_PAGE_SIZE = 25;

const EMPTY_TEXT: Record<FollowUpView, string> = {
  DUE: "Nothing is due.",
  UPCOMING: "Nothing planned.",
  DONE: "Nothing finished yet.",
  ALL: "No follow-ups yet.",
};

function parseSize(value: string | null): number {
  const n = Number(value);
  return PAGE_SIZE_OPTIONS.some((o) => o === n) ? n : DEFAULT_PAGE_SIZE;
}

function SkeletonRows() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading follow-ups"
      className="flex flex-col gap-2 p-4 lg:p-6"
    >
      {Array.from({ length: 8 }, (_, i) => (
        <Skeleton key={i} className="h-11 w-full" />
      ))}
    </div>
  );
}

/**
 * The Follow-ups page: what is due, coming or done, or all of it, with search, filters,
 * sorting and paging in the URL. Follow-ups are added on a record, so there is no Add button here.
 */
export function FollowUpsManagement() {
  const { searchParams, latestParams, setParams } = useUrlQuery();
  const { data: me } = useGetMeQuery();
  const exportDialog = useExportDialog();
  const handlers = useFollowUpDialogs();
  const { fallbackRef } = handlers;

  const urlSearch = (searchParams.get("q") ?? "").slice(0, FOLLOW_UP_MAX_SEARCH);
  // The query uses committed values; the filter panel uses the latest ones, so ticks show at once.
  const filters = readFollowUpFilters(searchParams);
  const filterValues = readFollowUpFilters(latestParams);
  const { view } = filters;
  const sort = parseFollowUpSort(searchParams.get("sort"), view);
  const pageSize = parseSize(searchParams.get("size"));
  const page = parsePage(searchParams.get("page"));

  const [searchText, setSearchText] = useState(urlSearch);
  const debouncedSearch = useDebouncedValue(
    searchText.trim().slice(0, FOLLOW_UP_MAX_SEARCH),
    300,
  );
  const [filtersOpen, setFiltersOpen] = useState(false);

  const scope = me?.isSuperAdmin ? "COMPANY" : me?.permissions.TASKS?.scope;
  const showAssigneeFilter = scope !== undefined && scope !== "OWN";
  const myId = me?.user.id;
  const columns = useColumnVisibility(
    "vista.follow-ups.columns",
    FOLLOW_UP_COLUMN_KEYS,
    showAssigneeFilter ? FOLLOW_UP_HIDDEN_WIDE : FOLLOW_UP_HIDDEN_OWN,
  );

  // Sync the box from the URL on Back/Forward (not while the user is typing).
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch);
  if (prevUrlSearch !== urlSearch) {
    setPrevUrlSearch(urlSearch);
    const typing =
      typeof document !== "undefined" &&
      document.activeElement?.id === "follow-up-search";
    if (!typing && searchText.trim() !== urlSearch) setSearchText(urlSearch);
  }

  // Push the debounced search into the URL.
  useEffect(() => {
    // Only once the debounce has caught up with the box (not a stale value after re-show).
    if (debouncedSearch !== searchText.trim().slice(0, FOLLOW_UP_MAX_SEARCH)) return;
    if (debouncedSearch !== urlSearch)
      setParams({ q: debouncedSearch || null });
    // Only react to the typed value, not to URL changes made elsewhere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const params: ListFollowUpsParams = {
    page,
    limit: pageSize,
    ...followUpListApiParams(filters, urlSearch, sort),
  };
  const { data, currentData, isLoading, isError, isFetching, refetch } =
    useListFollowUpsQuery(params, { refetchOnMountOrArgChange: true });

  // A page past the end (finished the last row, or ?page=9): go to the last valid page.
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
    module: "TASKS",
    owners: filterValues.assignees,
    tags: [],
    myId,
    rows: (data?.items ?? []).map((item) => ({
      owner: item.assignee,
      tags: [],
    })),
  });
  const clearFilters = () => setParams({ view: null, sort: null, type: null, assignee: null, due: null, "due-between": null });
  // Besides the view, which has its own empty text.
  const filtered = Boolean(
    urlSearch || filters.types.length > 0 || filters.assignees.length > 0,
  );

  const toolbar = (
    <>
      <Collapsible open={filtersOpen} onOpenChange={setFiltersOpen}>
        <div className="px-4 py-2.5 lg:px-6">
          <ListToolbar
            search={{
              id: "follow-up-search",
              label: "Search follow-ups",
              placeholder: "Search follow-ups and records",
              value: searchText,
              onChange: setSearchText,
            }}
            refreshLabel="Refresh follow-ups"
            onRefresh={() => void refetch()}
            isRefreshing={isFetching}
          >
            <FilterPanelTrigger
              activeCount={countActiveFilters(filterValues)}
            />
            <ColumnsMenu
              columns={FOLLOW_UP_COLUMNS}
              isVisible={columns.isVisible}
              onToggle={columns.setVisible}
              onReset={columns.reset}
              isDefault={columns.isDefault}
            />
            <ExportButton
              module="TASKS"
              disabled={!data || data.total === 0}
              onClick={() => exportDialog.show()}
            />
          </ListToolbar>
        </div>
        <FollowUpFilterPanel
          values={filterValues}
          names={names}
          showAssigneeFilter={showAssigneeFilter}
          myId={myId}
          total={data?.total}
          isUpdating={isFetching}
          setParams={setParams}
          onClearAll={clearFilters}
        />
      </Collapsible>
      {filtersOpen ? null : (
        <FollowUpFilterChips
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
      <div
        ref={(node) => {
          fallbackRef.current = node;
        }}
        tabIndex={-1}
        className="flex min-h-0 flex-1 flex-col outline-none"
      >
        {isLoading || (pastEnd && !isError) ? (
          <SkeletonRows />
        ) : isError ? (
          <div className="flex flex-col gap-3 p-4 lg:p-6">
            <Alert variant="destructive">
              <AlertTitle>Follow-ups could not be loaded</AlertTitle>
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
            <div className="flex flex-col items-start gap-3 py-6">
              <p className="text-sm text-muted-foreground">
                {filtered
                  ? "No follow-ups match these filters."
                  : EMPTY_TEXT[view]}
              </p>
              {filtered ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearchText("");
                    setParams({ q: null, type: null, assignee: null, due: null, "due-between": null });
                  }}
                >
                  Clear filters
                </Button>
              ) : view === "DUE" ? (
                <Button
                  variant="outline"
                  onClick={() => chooseFollowUpView(setParams, "all")}
                >
                  Show all
                </Button>
              ) : null}
            </div>
          </div>
        ) : data ? (
          <FollowUpTable
            items={data.items}
            view={view}
            sort={sort}
            onSort={(next) =>
              setParams({ sort: next === defaultFollowUpSort(view) ? null : next })
            }
            isVisible={columns.isVisible}
            handlers={handlers}
          />
        ) : null}
      </div>
      {handlers.dialogs}
      <ExportDialog
        config={FOLLOW_UPS_EXPORT_CONFIG}
        open={exportDialog.open}
        onOpenChange={exportDialog.onOpenChange}
        pageParams={searchParams}
      />
    </ListPageLayout>
  );
}
