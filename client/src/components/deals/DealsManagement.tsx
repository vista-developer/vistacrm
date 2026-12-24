"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon } from "@hugeicons/core-free-icons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Collapsible } from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ColumnsMenu } from "@/components/common/ColumnsMenu";
import { FilterPanelTrigger } from "@/components/common/FilterPanel";
import { LayoutToggle } from "@/components/common/LayoutToggle";
import {
  ListPagination,
  PAGE_SIZE_OPTIONS,
} from "@/components/common/ListPagination";
import { ListToolbar } from "@/components/common/ListToolbar";
import { ExportButton } from "@/components/common/ExportButton";
import { ExportDialog } from "@/components/common/ExportDialog";
import { SelectionBar } from "@/components/common/SelectionBar";
import { useDealsExportConfig } from "@/components/deals/deal-export";
import { ArchiveDealDialog } from "@/components/deals/ArchiveDealDialog";
import {
  dealActionsId,
  type DealRowHandlers,
} from "@/components/deals/DealActionsMenu";
import { DEAL_BOARD_REGION_ID, DealBoard } from "@/components/deals/DealBoard";
import {
  DealFilterChips,
  DealFilterPanel,
  countActiveFilters,
  dealFilterApiParams,
  readDealFilters,
  DEAL_MAX_SEARCH,
  DEAL_DEFAULT_SORT,
  parseDealSort,
  dealListApiParams,
} from "@/components/deals/DealFilters";
import { DealFormSheet } from "@/components/deals/DealFormSheet";
import {
  DEAL_COLUMNS,
  DEAL_COLUMN_KEYS,
  DEAL_DEFAULT_HIDDEN,
  DealTable,
} from "@/components/deals/DealTable";
import { LoseDealDialog } from "@/components/deals/LoseDealDialog";
import { ListPageLayout } from "@/components/layout/ListPageLayout";
import { ReassignDialog } from "@/components/ownership/ReassignDialog";
import { useColumnVisibility } from "@/hooks/useColumnVisibility";
import { useDealBoard } from "@/hooks/useDealBoard";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { useMoveDealStage } from "@/hooks/useMoveDealStage";
import { useExportDialog } from "@/hooks/useExportDialog";
import { usePermission } from "@/hooks/usePermission";
import { useRowSelection } from "@/hooks/useRowSelection";
import { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import {
  DEALS_LAYOUT_KEY,
  isStoredLayout,
  storeLayout,
  useStoredLayout,
  type StoredLayout,
} from "@/hooks/useStoredLayout";
import { useUnarchiveDeal } from "@/hooks/useUnarchiveDeal";
import { parsePage, useUrlQuery } from "@/hooks/useUrlQuery";
import { isApiError } from "@/lib/api-error";
import { ownerSnapshot, type ReassignSnapshot } from "@/lib/ownership";
import { useGetMeQuery } from "@/store/api/authApi";
import { useListDealsQuery } from "@/store/api/dealsApi";
import { useListStageOptionsQuery } from "@/store/api/pipelinesApi";
import type {
  DealDetail,
  DealListItem,
  ListDealsParams,
  StageRef,
} from "@/types";

const DEFAULT_PAGE_SIZE = 25;

function parseSize(value: string | null): number {
  const n = Number(value);
  return PAGE_SIZE_OPTIONS.some((o) => o === n) ? n : DEFAULT_PAGE_SIZE;
}

/** The reassign dialog names records by `name`; a deal's is its title. */
function reassignRows(deals: DealListItem[]) {
  return deals.map(({ id, title, owner }) => ({ id, name: title, owner }));
}

/**
 * After a card's menu moved it, its menu button is a new element in another column (or the card
 * went back) and focus is on nothing. Focus the button again, or the board if the card is no
 * longer on it. Never takes focus from anything else: it acts only while focus is on the page
 * itself, and it tries again after the menu has finished closing.
 */
function restoreActionsFocus(dealId: string) {
  const attempt = () => {
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    (
      document.getElementById(dealActionsId(dealId)) ??
      document.getElementById(DEAL_BOARD_REGION_ID)
    )?.focus();
  };
  window.requestAnimationFrame(() => window.requestAnimationFrame(attempt));
  window.setTimeout(attempt, 350);
}

export function DealsManagement() {
  const router = useRouter();
  const { searchParams, latestParams, setParams } = useUrlQuery();
  const { data: me } = useGetMeQuery();
  const { unarchive } = useUnarchiveDeal();
  const moveStage = useMoveDealStage();
  const canFilterByCompany = usePermission("ACCOUNTS", "view");
  const canExport = usePermission("DEALS", "export");
  const exportDialog = useExportDialog();
  const exportConfig = useDealsExportConfig();
  const stageOptions = useListStageOptionsQuery();
  const stages = stageOptions.data ?? [];

  const urlSearch = (searchParams.get("q") ?? "").slice(0, DEAL_MAX_SEARCH);
  // The query uses committed values; the filter panel uses the latest ones, so ticks show at once.
  const filters = readDealFilters(searchParams, canFilterByCompany);
  const filterValues = readDealFilters(latestParams, canFilterByCompany);
  const sort = parseDealSort(searchParams.get("sort"));
  const pageSize = parseSize(searchParams.get("size"));
  const page = parsePage(searchParams.get("page"));

  // The URL wins; otherwise the choice remembered on this device; the board by default. Null
  // until that is known (during hydration), when no query runs, so the wrong view never fetches.
  const layoutParam = searchParams.get("layout");
  const stored = useStoredLayout(DEALS_LAYOUT_KEY);
  const layout: StoredLayout | null = isStoredLayout(layoutParam)
    ? layoutParam
    : stored === "unknown"
      ? null
      : stored === "list"
        ? "list"
        : "board";

  const [searchText, setSearchText] = useState(urlSearch);
  const debouncedSearch = useDebouncedValue(
    searchText.trim().slice(0, DEAL_MAX_SEARCH),
    300,
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  const columns = useColumnVisibility(
    "vista.deals.columns",
    DEAL_COLUMN_KEYS,
    DEAL_DEFAULT_HIDDEN,
  );
  const formDialog = useExitableDialog<{ dealId?: string }>();
  const archiveDialog = useExitableDialog<DealListItem>();
  const loseDialog = useExitableDialog<{
    deal: DealListItem;
    stage: StageRef;
  }>();
  const reassignDialog = useExitableDialog<ReassignSnapshot>();
  const { hide: hideForm } = formDialog;
  const { hide: hideArchive } = archiveDialog;
  const { hide: hideLose } = loseDialog;
  const { hide: hideReassign } = reassignDialog;
  // The board move waiting for the reason dialog.
  const loseMove = useRef<number | null>(null);
  // The deal whose card menu started that move: focus returns to its button afterwards.
  const menuFocusId = useRef<string | null>(null);

  // When the page is hidden (kept mounted while a record is open) its effects are cleaned up:
  // close any dialog then, so it is closed when the list is shown again.
  useEffect(
    () => () => {
      hideForm();
      hideArchive();
      hideLose();
      hideReassign();
      loseMove.current = null;
      menuFocusId.current = null;
    },
    [hideForm, hideArchive, hideLose, hideReassign],
  );

  // Sync the box from the URL on Back/Forward (not while the user is typing).
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch);
  if (prevUrlSearch !== urlSearch) {
    setPrevUrlSearch(urlSearch);
    const typing =
      typeof document !== "undefined" &&
      document.activeElement?.id === "deal-search";
    if (!typing && searchText.trim() !== urlSearch) setSearchText(urlSearch);
  }

  // Push the debounced search into the URL.
  useEffect(() => {
    // Only once the debounce has caught up with the box (not a stale value after re-show).
    if (debouncedSearch !== searchText.trim().slice(0, DEAL_MAX_SEARCH)) return;
    if (debouncedSearch !== urlSearch)
      setParams({ q: debouncedSearch || null });
    // Only react to the typed value, not to URL changes made elsewhere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const apiFilters = dealFilterApiParams(filters);
  const params: ListDealsParams = {
    page,
    limit: pageSize,
    ...dealListApiParams(filters, urlSearch, sort),
  };

  const { data, currentData, isLoading, isError, isFetching, refetch } =
    useListDealsQuery(params, { skip: layout !== "list" });

  // The board asks for every column at once; the list's page and size do not apply to it.
  const board = useDealBoard({
    enabled: layout === "board",
    filters: {
      search: urlSearch || undefined,
      ...apiFilters,
      archived: filters.archived || undefined,
      sort,
    },
  });
  // With the Export right every row can be ticked; Reassign then acts only on the rows that allow it.
  const selectable =
    (canExport
      ? currentData?.items
      : currentData?.items.filter((row) => row.actions.reassign)) ?? [];
  const selection = useRowSelection(selectable, JSON.stringify(params));
  const reassignable = selection.selected.filter((row) => row.actions.reassign);

  // A page past the end (archived the last row, or ?page=9): go to the last valid page.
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

  const scope = me?.isSuperAdmin ? "COMPANY" : me?.permissions.DEALS?.scope;
  const showOwnerFilter = scope !== undefined && scope !== "OWN";
  const myId = me?.user.id;

  const rows = layout === "board" ? board.rows : (data?.items ?? []);
  const names = useSelectedFilterNames({
    module: "DEALS",
    owners: filterValues.owners,
    tags: filterValues.tags,
    companies: filterValues.companies,
    canLookupCompanies: canFilterByCompany,
    myId,
    rows,
  });
  const clearFilters = () =>
    setParams({
      stage: null,
      company: null,
      owner: null,
      tag: null,
      created: null,
      closed: null,
      reason: null,
      view: null,
    });

  const filtered = Boolean(urlSearch || countActiveFilters(filters) > 0);

  function chooseLayout(next: StoredLayout) {
    selection.clear();
    storeLayout(DEALS_LAYOUT_KEY, next);
    // Search and filters stay; `setParams` drops only the page.
    setParams({ layout: next });
  }

  /**
   * Move a deal to another stage (drop or menu). On the board the board hears about it first and
   * synchronously, so the card is drawn in the new column from the same render as the end of the
   * drag. Lost asks for a reason first; closing that dialog without saving puts the card back.
   */
  async function changeStage(
    deal: DealListItem,
    to: StageRef,
    { fromMenu = false }: { fromMenu?: boolean } = {},
  ) {
    if (to.type === "WON") return;
    const onBoard = layout === "board";
    if (to.id === deal.stage.id) {
      // Only a lost deal's reason can change without moving.
      if (to.type === "LOST" && deal.actions.edit && !deal.archivedAt) {
        loseMove.current = null;
        menuFocusId.current = fromMenu ? deal.id : null;
        loseDialog.show({ deal, stage: to });
      }
      return;
    }
    if (!deal.actions.move || (onBoard && board.isMoving(deal.id))) return;
    const token = onBoard ? board.begin(deal, to.id) : null;
    if (to.type === "LOST") {
      // The card waits in Lost; closing the dialog without saving puts it back.
      loseMove.current = token;
      // The dialog gives focus back itself; the card's button is found again once it has closed.
      menuFocusId.current = fromMenu && onBoard ? deal.id : null;
      loseDialog.show({ deal, stage: to });
      return;
    }
    // The card's menu button was remounted in the new column: focus it again.
    if (fromMenu && onBoard) restoreActionsFocus(deal.id);
    const result = await moveStage(deal, { stageId: to.id }, to);
    if (token === null) return;
    // Acts only on this move; a newer move of the same card is not touched.
    if (result.ok) board.saved(token, result.deal.updatedAt, result.savedAt);
    else {
      board.discard(token);
      if (fromMenu) restoreActionsFocus(deal.id);
    }
  }

  // The row menu is the same in the table and on the board cards; only the stage change differs
  // (the board keeps the card where it was moved while saving).
  const rowHandlers: DealRowHandlers = {
    stages,
    onEdit: (deal) => formDialog.show({ dealId: deal.id }),
    onReassign: (deal) => reassignDialog.show(ownerSnapshot("DEALS", reassignRows([deal]))),
    onArchive: (deal) => archiveDialog.show(deal),
    onUnarchive: (deal) => void unarchive(deal),
    onChangeStage: (deal, stage) =>
      void changeStage(deal, stage, { fromMenu: true }),
  };

  const toolbar = (
    <>
      <Collapsible open={filtersOpen} onOpenChange={setFiltersOpen}>
        <div className="px-4 py-2.5 lg:px-6">
          {selection.count > 0 && layout === "list" ? (
            <SelectionBar
              count={selection.count}
              onClear={selection.clear}
              reassignable={reassignable.length}
              onChangeOwner={() =>
                reassignDialog.show(ownerSnapshot("DEALS", reassignRows(reassignable)))
              }
              onExport={() => exportDialog.show("selected")}
              exportModule="DEALS"
            />
          ) : (
            <ListToolbar
              search={{
                id: "deal-search",
                label: "Search deals",
                placeholder: "Search title or company",
                value: searchText,
                onChange: setSearchText,
              }}
              refreshLabel="Refresh deals"
              onRefresh={() =>
                layout === "board" ? board.refetch() : void refetch()
              }
              isRefreshing={layout === "board" ? board.isFetching : isFetching}
              actions={
                <>
                  <LayoutToggle value={layout} onChange={chooseLayout} />
                  <PermissionGate module="DEALS" action="create">
                    <Button
                      type="button"
                      size="sm"
                      className="max-md:h-11"
                      onClick={() => formDialog.show({})}
                    >
                      <HugeiconsIcon
                        icon={Add01Icon}
                        strokeWidth={2}
                        data-icon="inline-start"
                      />
                      Add deal
                    </Button>
                  </PermissionGate>
                </>
              }
            >
              <FilterPanelTrigger
                activeCount={countActiveFilters(filterValues)}
              />
              {layout === "board" ? null : (
                <ColumnsMenu
                  columns={DEAL_COLUMNS}
                  isVisible={columns.isVisible}
                  onToggle={columns.setVisible}
                  onReset={columns.reset}
                  isDefault={columns.isDefault}
                />
              )}
              {layout === "board" ? null : (
                <ExportButton
                  module="DEALS"
                  disabled={!data || data.total === 0}
                  onClick={() => exportDialog.show()}
                />
              )}
            </ListToolbar>
          )}
        </div>
        <DealFilterPanel
          values={filterValues}
          names={names}
          canFilterByCompany={canFilterByCompany}
          showOwnerFilter={showOwnerFilter}
          myId={myId}
          total={layout === "board" ? board.total : data?.total}
          isUpdating={layout === "board" ? board.isFetching : isFetching}
          setParams={setParams}
          onClearAll={clearFilters}
        />
      </Collapsible>
      {filtersOpen ? null : (
        <DealFilterChips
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
    layout === "list" && !isLoading && !isError && data ? (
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

  const listSkeleton = (
    <div
      aria-busy="true"
      aria-label="Loading deals"
      className="flex flex-col gap-2 p-4 lg:p-6"
    >
      {Array.from({ length: 8 }, (_, i) => (
        <Skeleton key={i} className="h-11 w-full" />
      ))}
    </div>
  );

  const emptyState = (
    <div className="p-4 lg:p-6">
      <div className="flex flex-col items-start gap-3 py-6">
        <p className="text-sm text-muted-foreground">
          {filtered ? "No deals match these filters." : "No deals yet."}
        </p>
        {filtered ? (
          <Button
            variant="secondary"
            onClick={() => {
              setSearchText("");
              setParams({
                q: null,
                stage: null,
                company: null,
                owner: null,
                tag: null,
                created: null,
                closed: null,
                reason: null,
                view: null,
              });
            }}
          >
            Clear filters
          </Button>
        ) : (
          <PermissionGate module="DEALS" action="create">
            <Button onClick={() => formDialog.show({})}>Add deal</Button>
          </PermissionGate>
        )}
      </div>
    </div>
  );

  const notSetUp =
    layout === "board" &&
    board.isError &&
    isApiError(board.error) &&
    board.error.status === 409;

  let content;
  if (layout === null) {
    content = listSkeleton;
  } else if (layout === "board") {
    if (notSetUp) {
      content = (
        <div className="flex flex-col items-start gap-3 p-4 lg:p-6">
          <p className="text-sm text-muted-foreground">
            Deal stages are not set up yet.
          </p>
          <Button
            variant="secondary"
            onClick={() => board.refetch()}
            disabled={board.isFetching}
          >
            Refresh
          </Button>
        </div>
      );
    } else if (board.isError) {
      content = (
        <div className="flex flex-col gap-3 p-4 lg:p-6">
          <Alert variant="destructive">
            <AlertTitle>Deals could not be loaded</AlertTitle>
            <AlertDescription>Something went wrong. Try again.</AlertDescription>
          </Alert>
          <div>
            <Button
              variant="secondary"
              onClick={() => board.refetch()}
              disabled={board.isFetching}
            >
              Retry
            </Button>
          </div>
        </div>
      );
    } else if (board.hasData && board.total === 0 && !board.isFetching) {
      content = emptyState;
    } else {
      content = (
        <>
          {board.isStale ? (
            <div className="px-4 pt-3 lg:px-6">
              <Alert variant="destructive">
                <AlertTitle>Deals could not be refreshed</AlertTitle>
                <AlertDescription className="flex flex-wrap items-center gap-3">
                  The board below may be out of date.
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => board.refetch()}
                    disabled={board.isFetching}
                  >
                    Retry
                  </Button>
                </AlertDescription>
              </Alert>
            </div>
          ) : null}
          <DealBoard
            board={board}
            dragEnabled={!filters.archived}
            onMove={(deal, to) => void changeStage(deal, to)}
            handlers={rowHandlers}
          />
        </>
      );
    }
  } else if (isLoading || (pastEnd && !isError)) {
    content = listSkeleton;
  } else if (isError) {
    content = (
      <div className="flex flex-col gap-3 p-4 lg:p-6">
        <Alert variant="destructive">
          <AlertTitle>Deals could not be loaded</AlertTitle>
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
    content = emptyState;
  } else if (data) {
    content = (
      <DealTable
        deals={data.items}
        selectableIds={selectable.map(({ id }) => id)}
        selection={selection}
        sort={sort}
        onSort={(next) =>
          setParams({ sort: next === DEAL_DEFAULT_SORT ? null : next })
        }
        {...rowHandlers}
        isVisible={columns.isVisible}
      />
    );
  } else {
    content = null;
  }

  return (
    <>
      <ListPageLayout toolbar={toolbar} footer={footer} stickyToolbar>
        {content}
      </ListPageLayout>

      <DealFormSheet
        open={formDialog.open}
        session={formDialog.session}
        openedAt={formDialog.openedAt}
        dealId={formDialog.value?.dealId}
        onClose={formDialog.hide}
        onExited={formDialog.clear}
        onCreated={(created: DealDetail) => router.push(`/deals/${created.id}`)}
      />
      <ReassignDialog dialog={reassignDialog} onMoved={selection.clear} />
      <ExportDialog
        config={exportConfig}
        open={exportDialog.open}
        onOpenChange={exportDialog.onOpenChange}
        pageParams={searchParams}
        selectedIds={selection.selected.map((row) => row.id)}
        initialRows={exportDialog.rows}
      />
      <LoseDealDialog
        open={loseDialog.open}
        session={loseDialog.session}
        deal={loseDialog.value?.deal ?? null}
        lostStage={loseDialog.value?.stage ?? null}
        onClose={() => {
          loseDialog.hide();
          // Closed without saving: the card goes back to its column.
          if (loseMove.current !== null) board.cancelUnsaved(loseMove.current);
          loseMove.current = null;
        }}
        onSaved={(saved, savedAt) => {
          if (loseMove.current !== null)
            board.saved(loseMove.current, saved.updatedAt, savedAt);
          // Released here: `onClose` follows at once and must not cancel a saved move.
          loseMove.current = null;
        }}
        onExited={() => {
          loseDialog.clear();
          // After the dialog's own focus return: the card was drawn or put back meanwhile.
          if (menuFocusId.current) restoreActionsFocus(menuFocusId.current);
          menuFocusId.current = null;
        }}
      />
      <ArchiveDealDialog
        open={archiveDialog.open}
        deal={archiveDialog.value}
        onClose={archiveDialog.hide}
        onExited={archiveDialog.clear}
      />
    </>
  );
}
