"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Collapsible } from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { FilterPanelTrigger } from "@/components/common/FilterPanel";
import { LayoutToggle } from "@/components/common/LayoutToggle";
import {
  ListPagination,
  PAGE_SIZE_OPTIONS,
} from "@/components/common/ListPagination";
import { ExportButton } from "@/components/common/ExportButton";
import { ExportDialog } from "@/components/common/ExportDialog";
import { ListToolbar } from "@/components/common/ListToolbar";
import { useServiceWorkExportConfig } from "@/components/services/service-export";
import { useExportDialog } from "@/hooks/useExportDialog";
import { ListPageLayout } from "@/components/layout/ListPageLayout";
import { AskForDocumentsDialog } from "@/components/services/AskForDocumentsDialog";
import { ChangeDueDateDialog } from "@/components/services/ChangeDueDateDialog";
import { FinishWorkDialog } from "@/components/services/FinishWorkDialog";
import {
  ReassignWorkDialog,
  type ReassignTarget,
} from "@/components/services/ReassignWorkDialog";
import {
  SERVICE_BOARD_REGION_ID,
  ServiceBoard,
} from "@/components/services/ServiceBoard";
import {
  ServiceCycleTable,
} from "@/components/services/ServiceCycleTable";
import {
  CLEAR_SERVICE_FILTERS,
  ServiceFilterChips,
  ServiceFilterPanel,
  countServiceFilters,
  readServiceFilters,
  SERVICE_MAX_SEARCH,
  SERVICE_DEFAULT_SORT,
  parseServiceSort,
  serviceSharedApiParams,
  serviceListApiParams,
} from "@/components/services/ServiceFilters";
import {
  serviceActionsId,
  type ServiceWorkHandlers,
} from "@/components/services/ServiceWorkActionsMenu";
import { ServiceWorkSheet } from "@/components/services/ServiceWorkSheet";
import { ServiceWorkSummaryLine } from "@/components/services/ServiceWorkSummaryLine";
import { SkipWorkDialog } from "@/components/services/SkipWorkDialog";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { useMoveServiceWork } from "@/hooks/useMoveServiceWork";
import { usePermission } from "@/hooks/usePermission";
import { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import { useServiceBoard } from "@/hooks/useServiceBoard";
import {
  SERVICES_LAYOUT_KEY,
  isStoredLayout,
  storeLayout,
  useStoredLayout,
  type StoredLayout,
} from "@/hooks/useStoredLayout";
import { parsePage, useUrlQuery } from "@/hooks/useUrlQuery";
import { useGetMeQuery } from "@/store/api/authApi";
import { useListServiceCyclesQuery } from "@/store/api/clientServicesApi";
import type {
  ListServiceCyclesParams,
  ServiceBoardStatus,
  ServiceCycleStatus,
  ServiceWorkCard,
} from "@/types";

const DEFAULT_PAGE_SIZE = 25;

function parseSize(value: string | null): number {
  const n = Number(value);
  return PAGE_SIZE_OPTIONS.some((o) => o === n) ? n : DEFAULT_PAGE_SIZE;
}

/**
 * After a card's menu moved it, its menu button is a new element in another column (or the card
 * went back) and focus is on nothing. Focus the button again, or the board if the card is no
 * longer on it. Never takes focus from anything else, and tries again after the menu has closed.
 */
function restoreActionsFocus(workId: string) {
  const attempt = () => {
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    (
      document.getElementById(serviceActionsId(workId)) ??
      document.getElementById(SERVICE_BOARD_REGION_ID)
    )?.focus();
  };
  window.requestAnimationFrame(() => window.requestAnimationFrame(attempt));
  window.setTimeout(attempt, 350);
}

/**
 * `/services`: the service work of the reader's scope as a board (a column per status) or a list.
 * Filters, search, sort and page live in the URL. A piece of work opens in a side sheet, from a card,
 * a row or a link such as `/services?work=<id>`. Dragging a card and the card menu's "Move to" share
 * `changeStatus`; Done and Skip ask their questions first.
 */
export function ServicesManagement() {
  const { searchParams, latestParams, setParams } = useUrlQuery();
  const { data: me } = useGetMeQuery();
  const move = useMoveServiceWork();
  const exportDialog = useExportDialog();
  const exportConfig = useServiceWorkExportConfig();
  const canFilterServices = usePermission("CATALOG", "view");
  const canFilterClients = usePermission("ACCOUNTS", "view");

  const scope = me?.isSuperAdmin
    ? "COMPANY"
    : me?.permissions.CLIENT_SERVICES?.scope;
  const showOwnerFilter = scope !== undefined && scope !== "OWN";
  const myId = me?.user.id;

  const access = {
    owners: showOwnerFilter,
    services: canFilterServices,
    clients: canFilterClients,
  };
  const urlSearch = (searchParams.get("q") ?? "").slice(0, SERVICE_MAX_SEARCH);
  const filters = readServiceFilters(searchParams, access);
  const filterValues = readServiceFilters(latestParams, access);
  const sort = parseServiceSort(searchParams.get("sort"));
  const pageSize = parseSize(searchParams.get("size"));
  const page = parsePage(searchParams.get("page"));

  // The URL wins; otherwise the choice remembered on this device; the board by default. Null until
  // that is known (during hydration), when no query runs, so the wrong view never fetches.
  const layoutParam = searchParams.get("layout");
  const stored = useStoredLayout(SERVICES_LAYOUT_KEY);
  const layout: StoredLayout | null = isStoredLayout(layoutParam)
    ? layoutParam
    : stored === "unknown"
      ? null
      : stored === "list"
        ? "list"
        : "board";
  const isBoard = layout === "board";

  const [searchText, setSearchText] = useState(urlSearch);
  const debouncedSearch = useDebouncedValue(
    searchText.trim().slice(0, SERVICE_MAX_SEARCH),
    300,
  );
  const [filtersOpen, setFiltersOpen] = useState(false);

  // A piece of work opens from a card or row, or from a link such as /services?work={id}.
  const workParam = searchParams.get("work");
  const [openWork, setOpenWork] = useState<string | null>(workParam);
  const [prevWorkParam, setPrevWorkParam] = useState(workParam);
  if (prevWorkParam !== workParam) {
    setPrevWorkParam(workParam);
    if (workParam) setOpenWork(workParam);
  }

  const finishDialog = useExitableDialog<ServiceWorkCard>();
  const skipDialog = useExitableDialog<ServiceWorkCard>();
  const reassignDialog = useExitableDialog<ReassignTarget>();
  const dueDialog = useExitableDialog<ServiceWorkCard>();
  // The id of the work to ask the client about (read again by the dialog).
  const askDialog = useExitableDialog<string>();
  const { hide: hideFinish } = finishDialog;
  const { hide: hideSkip } = skipDialog;
  const { hide: hideReassign } = reassignDialog;
  const { hide: hideDue } = dueDialog;
  const { hide: hideAsk } = askDialog;
  // The board move waiting for the Done dialog.
  const finishMove = useRef<number | null>(null);
  // The work whose card menu started that move: focus returns to its button afterwards.
  const menuFocusId = useRef<string | null>(null);

  // When the page is hidden (kept mounted while a record is open) its effects are cleaned up:
  // close any dialog then, so it is closed when the list is shown again.
  useEffect(
    () => () => {
      hideFinish();
      hideSkip();
      hideReassign();
      hideDue();
      hideAsk();
      finishMove.current = null;
      menuFocusId.current = null;
    },
    [hideFinish, hideSkip, hideReassign, hideDue, hideAsk],
  );

  // Sync the box from the URL on Back/Forward (not while the user is typing).
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch);
  if (prevUrlSearch !== urlSearch) {
    setPrevUrlSearch(urlSearch);
    const typing =
      typeof document !== "undefined" &&
      document.activeElement?.id === "service-search";
    if (!typing && searchText.trim() !== urlSearch) setSearchText(urlSearch);
  }

  useEffect(() => {
    // Only once the debounce has caught up with the box (not a stale value after re-show).
    if (debouncedSearch !== searchText.trim().slice(0, SERVICE_MAX_SEARCH)) return;
    if (debouncedSearch !== urlSearch)
      setParams({ q: debouncedSearch || null });
    // Only react to the typed value, not to URL changes made elsewhere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const apiFilters = serviceSharedApiParams(filters, urlSearch);
  const params: ListServiceCyclesParams = {
    page,
    limit: pageSize,
    ...serviceListApiParams(filters, urlSearch, sort),
  };
  const { data, currentData, isLoading, isError, isFetching, refetch } =
    useListServiceCyclesQuery(params, { skip: layout !== "list" });

  // The board asks for every column at once; the list's page and size do not apply to it.
  const board = useServiceBoard({ enabled: isBoard, filters: apiFilters });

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

  const rows = isBoard ? board.rows : (data?.items ?? []);
  const names = useSelectedFilterNames({
    module: "CLIENT_SERVICES",
    owners: filterValues.owners,
    tags: [],
    companies: filterValues.clients,
    canLookupCompanies: canFilterClients,
    myId,
    rows: rows.map((w) => ({
      owner: w.assignee,
      tags: [],
      account: w.client.name ? { id: w.client.id, name: w.client.name } : null,
    })),
  });

  const filtered = Boolean(urlSearch || countServiceFilters(filters, isBoard) > 0);
  const clearFilters = () => setParams(CLEAR_SERVICE_FILTERS);

  function chooseLayout(next: StoredLayout) {
    storeLayout(SERVICES_LAYOUT_KEY, next);
    // Search and filters stay; `setParams` drops only the page.
    setParams({ layout: next });
  }

  /**
   * Move work to another status (drop, card menu or list). On the board the board hears about it
   * first and synchronously, so the card is drawn in the new column from the same render as the end
   * of the drag. Done asks for the day and a reference first; closing that dialog without saving
   * puts the card back. Skip asks for a reason; a skipped card leaves the board once it is saved.
   */
  async function changeStatus(
    work: ServiceWorkCard,
    to: ServiceCycleStatus,
    { fromMenu = false }: { fromMenu?: boolean } = {},
  ) {
    if (to === work.status || !work.actions.move) return;
    if (isBoard && board.isMoving(work.id)) return;
    if (to === "SKIPPED") {
      menuFocusId.current = fromMenu && isBoard ? work.id : null;
      skipDialog.show(work);
      return;
    }
    const token = isBoard ? board.begin(work, to as ServiceBoardStatus) : null;
    if (to === "DONE") {
      // The card waits in Done; closing the dialog without saving puts it back.
      finishMove.current = token;
      menuFocusId.current = fromMenu && isBoard ? work.id : null;
      finishDialog.show(work);
      return;
    }
    // The card's menu button was remounted in the new column: focus it again.
    if (fromMenu && isBoard) restoreActionsFocus(work.id);
    const result = await move(
      work,
      { status: to },
      // A move into Waiting for documents sends nothing; the toast offers to ask the client.
      { onAsk: (saved) => askDialog.show(saved.id) },
    );
    if (token === null) return;
    // Acts only on this move; a newer move of the same card is not touched.
    if (result.ok) board.saved(token, result.work.updatedAt, result.savedAt);
    else {
      board.discard(token);
      if (fromMenu) restoreActionsFocus(work.id);
    }
  }

  // The card menu is the same on the board and the list; only the move differs (the board keeps the
  // card where it was dropped while saving).
  const handlers: ServiceWorkHandlers = {
    onOpen: (work) => setOpenWork(work.id),
    onMove: (work, to) => void changeStatus(work, to, { fromMenu: true }),
    onReassign: (work) => reassignDialog.show({ kind: "work", work }),
    onChangeDue: (work) => dueDialog.show(work),
    onAsk: (work) => askDialog.show(work.id),
  };

  const toolbar = (
    <>
      <Collapsible open={filtersOpen} onOpenChange={setFiltersOpen}>
        <div className="px-4 py-2.5 lg:px-6">
          <ListToolbar
            search={{
              id: "service-search",
              label: "Search service work",
              placeholder: "Search client, service or reference",
              value: searchText,
              onChange: setSearchText,
            }}
            refreshLabel="Refresh service work"
            onRefresh={() => (isBoard ? board.refetch() : void refetch())}
            isRefreshing={isBoard ? board.isFetching : isFetching}
            actions={<LayoutToggle value={layout} onChange={chooseLayout} />}
          >
            <FilterPanelTrigger
              activeCount={countServiceFilters(filterValues, isBoard)}
            />
            {isBoard ? null : (
              <ExportButton
                module="CLIENT_SERVICES"
                disabled={!data || data.total === 0}
                onClick={() => exportDialog.show()}
              />
            )}
          </ListToolbar>
        </div>
        <ServiceFilterPanel
          values={filterValues}
          names={names}
          board={isBoard}
          showOwnerFilter={showOwnerFilter}
          canFilterServices={canFilterServices}
          canFilterClients={canFilterClients}
          myId={myId}
          total={isBoard ? board.total : data?.total}
          isUpdating={isBoard ? board.isFetching : isFetching}
          setParams={setParams}
          onClearAll={clearFilters}
        />
      </Collapsible>
      {filtersOpen ? null : (
        <ServiceFilterChips
          values={filterValues}
          names={names}
          board={isBoard}
          canFilterServices={canFilterServices}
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
      aria-label="Loading service work"
      className="flex flex-col gap-2 p-4 lg:p-6"
    >
      {Array.from({ length: 8 }, (_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );

  const emptyState = (
    <div className="p-4 lg:p-6">
      <div className="flex flex-col items-start gap-3 py-6">
        <p className="max-w-prose text-sm text-muted-foreground">
          {filtered
            ? "No work matches these filters"
            : "No service work yet. Work appears once a client's first payment is recorded and their services have someone assigned."}
        </p>
        {filtered ? (
          <Button
            className="max-md:h-11"
            variant="secondary"
            onClick={() => {
              setSearchText("");
              setParams({ q: null, ...CLEAR_SERVICE_FILTERS });
            }}
          >
            Clear filters
          </Button>
        ) : null}
      </div>
    </div>
  );

  const loadError = (retry: () => void, busy: boolean) => (
    <div className="flex flex-col gap-3 p-4 lg:p-6">
      <Alert variant="destructive">
        <AlertTitle>Service work could not be loaded</AlertTitle>
        <AlertDescription>Something went wrong. Try again.</AlertDescription>
      </Alert>
      <div>
        <Button variant="secondary" onClick={retry} disabled={busy} className="max-md:h-11">
          Retry
        </Button>
      </div>
    </div>
  );

  let content;
  if (layout === null) {
    content = listSkeleton;
  } else if (isBoard) {
    if (board.isError) {
      content = loadError(board.refetch, board.isFetching);
    } else if (board.hasData && board.total === 0 && !board.isFetching) {
      content = emptyState;
    } else {
      content = (
        <>
          {board.isStale ? (
            <div className="px-4 pt-3 lg:px-6">
              <Alert variant="destructive">
                <AlertTitle>Service work could not be refreshed</AlertTitle>
                <AlertDescription
                  role="alert"
                  className="flex flex-wrap items-center gap-3"
                >
                  The board below may be out of date.
                  <Button
                    size="sm"
                    className="max-md:h-11"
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
          <ServiceBoard
            board={board}
            onMove={(work, to) => void changeStatus(work, to)}
            handlers={handlers}
          />
        </>
      );
    }
  } else if (isLoading || (pastEnd && !isError)) {
    content = listSkeleton;
  } else if (isError) {
    content = loadError(() => void refetch(), isFetching);
  } else if (data && data.items.length === 0) {
    content = emptyState;
  } else if (data) {
    content = (
      <ServiceCycleTable
        items={data.items}
        sort={sort}
        onSort={(next) =>
          setParams({ sort: next === SERVICE_DEFAULT_SORT ? null : next })
        }
        onOpen={setOpenWork}
      />
    );
  } else {
    content = null;
  }

  return (
    <>
      <ListPageLayout toolbar={toolbar} footer={footer} stickyToolbar>
        {/* The summary counts open work only, so it would show misleading zeros for an outcome. */}
        {filters.outcomes.length > 0 ? null : (
          <ServiceWorkSummaryLine filters={apiFilters} />
        )}
        {content}
      </ListPageLayout>

      <ServiceWorkSheet
        workId={openWork}
        onClose={() => {
          setOpenWork(null);
          // Take the link out of the address so Back and a refresh do not open it again.
          if (workParam) setParams({ work: null, page: page > 1 ? String(page) : null });
        }}
      />
      <FinishWorkDialog
        open={finishDialog.open}
        session={finishDialog.session}
        work={finishDialog.value}
        onClose={() => {
          finishDialog.hide();
          // Closed without saving: the card goes back to its column.
          if (finishMove.current !== null) board.cancelUnsaved(finishMove.current);
          finishMove.current = null;
        }}
        onSaved={(result) => {
          if (finishMove.current !== null)
            board.saved(finishMove.current, result.work.updatedAt, result.savedAt);
          // Released here: `onClose` follows at once and must not cancel a saved move.
          finishMove.current = null;
        }}
        onExited={() => {
          finishDialog.clear();
          if (menuFocusId.current) restoreActionsFocus(menuFocusId.current);
          menuFocusId.current = null;
        }}
      />
      <SkipWorkDialog
        open={skipDialog.open}
        session={skipDialog.session}
        work={skipDialog.value}
        onClose={skipDialog.hide}
        onExited={() => {
          skipDialog.clear();
          if (menuFocusId.current) restoreActionsFocus(menuFocusId.current);
          menuFocusId.current = null;
        }}
      />
      <ReassignWorkDialog
        open={reassignDialog.open}
        session={reassignDialog.session}
        target={reassignDialog.value}
        onClose={reassignDialog.hide}
        onExited={reassignDialog.clear}
      />
      <ChangeDueDateDialog
        open={dueDialog.open}
        session={dueDialog.session}
        work={dueDialog.value}
        onClose={dueDialog.hide}
        onExited={dueDialog.clear}
      />
      <AskForDocumentsDialog
        open={askDialog.open}
        session={askDialog.session}
        workId={askDialog.value}
        onClose={askDialog.hide}
        onExited={askDialog.clear}
      />
      <ExportDialog
        config={exportConfig}
        open={exportDialog.open}
        onOpenChange={exportDialog.onOpenChange}
        pageParams={searchParams}
      />
    </>
  );
}
