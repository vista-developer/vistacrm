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
import {
  ListPagination,
  PAGE_SIZE_OPTIONS,
} from "@/components/common/ListPagination";
import { LayoutToggle } from "@/components/common/LayoutToggle";
import { ListToolbar } from "@/components/common/ListToolbar";
import { useFollowUpDialogs } from "@/components/follow-ups/useFollowUpDialogs";
import { ListPageLayout } from "@/components/layout/ListPageLayout";
import { ArchiveLeadDialog } from "@/components/leads/ArchiveLeadDialog";
import { LeadBoard, LEAD_BOARD_REGION_ID } from "@/components/leads/LeadBoard";
import { leadActionsId } from "@/components/leads/LeadActionsMenu";
import { LeadFormSheet } from "@/components/leads/LeadFormSheet";
import {
  LeadFilterChips,
  LeadFilterPanel,
  leadFilterApiParams,
  countActiveFilters,
  readLeadFilters,
  LEAD_MAX_SEARCH,
  LEAD_DEFAULT_SORT,
  parseLeadSort,
  leadListApiParams,
} from "@/components/leads/LeadFilters";
import {
  LEAD_COLUMNS,
  LEAD_COLUMN_KEYS,
  LEAD_DEFAULT_HIDDEN,
  LeadTable,
} from "@/components/leads/LeadTable";
import { useColumnVisibility } from "@/hooks/useColumnVisibility";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { ReassignDialog } from "@/components/ownership/ReassignDialog";
import { ownerSnapshot, type ReassignSnapshot } from "@/lib/ownership";
import { ImportButton } from "@/components/imports/ImportButton";
import { ExportButton } from "@/components/common/ExportButton";
import { ExportDialog } from "@/components/common/ExportDialog";
import { SelectionBar } from "@/components/common/SelectionBar";
import { LEADS_EXPORT_CONFIG } from "@/components/leads/lead-export";
import { useExportDialog } from "@/hooks/useExportDialog";
import { usePermission } from "@/hooks/usePermission";
import { useRowSelection } from "@/hooks/useRowSelection";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import {
  useChangeLeadStatus,
  type StatusSubject,
} from "@/hooks/useChangeLeadStatus";
import type { LeadRowHandlers } from "@/components/leads/LeadActionsMenu";
import { isLeadClosed, type LeadClosedStatus } from "@/lib/leads";
import { UnqualifyLeadDialog } from "@/components/leads/UnqualifyLeadDialog";
import { useUnarchiveLead } from "@/hooks/useUnarchiveLead";
import { LEAD_BOARD_STATUSES, useLeadBoard } from "@/hooks/useLeadBoard";
import {
  isStoredLayout,
  LEADS_LAYOUT_KEY,
  storeLayout,
  useStoredLayout,
  type StoredLayout,
} from "@/hooks/useStoredLayout";
import { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import { parsePage, useUrlQuery } from "@/hooks/useUrlQuery";
import { useGetMeQuery } from "@/store/api/authApi";
import { useListLeadsQuery } from "@/store/api/leadsApi";
import type {
  LeadDetail,
  LeadListItem,
  LeadStatus,
  ListLeadsParams,
} from "@/types";

const DEFAULT_PAGE_SIZE = 25;

function parseSize(value: string | null): number {
  const n = Number(value);
  return PAGE_SIZE_OPTIONS.some((o) => o === n) ? n : DEFAULT_PAGE_SIZE;
}

/**
 * After a card's menu moved it, its menu button is a new element in another column (or the card
 * went back) and focus is on nothing. Focus the button again, or the board if the card is no
 * longer on it. Never takes focus from anything else: it acts only while focus is on the page
 * itself, and it tries again after the menu has finished closing.
 */
function restoreActionsFocus(leadId: string) {
  const attempt = () => {
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    (
      document.getElementById(leadActionsId(leadId)) ??
      document.getElementById(LEAD_BOARD_REGION_ID)
    )?.focus();
  };
  window.requestAnimationFrame(() => window.requestAnimationFrame(attempt));
  window.setTimeout(attempt, 350);
}

export function LeadsManagement() {
  const router = useRouter();
  const { searchParams, latestParams, setParams } = useUrlQuery();
  const { data: me } = useGetMeQuery();
  const { unarchive } = useUnarchiveLead();
  const changeStatus = useChangeLeadStatus();
  const canExport = usePermission("LEADS", "export");
  const exportDialog = useExportDialog();

  const urlSearch = (searchParams.get("q") ?? "").slice(0, LEAD_MAX_SEARCH);
  // The query uses committed values; the filter panel uses the latest ones, so ticks show at once.
  const filters = readLeadFilters(searchParams);
  const filterValues = readLeadFilters(latestParams);
  const sort = parseLeadSort(searchParams.get("sort"));
  const pageSize = parseSize(searchParams.get("size"));
  const page = parsePage(searchParams.get("page"));

  // The URL wins; otherwise the choice remembered on this device. Null until that is known
  // (during hydration), when no query runs, so the wrong view never fetches.
  const layoutParam = searchParams.get("layout");
  const stored = useStoredLayout(LEADS_LAYOUT_KEY);
  const layout: StoredLayout | null = isStoredLayout(layoutParam)
    ? layoutParam
    : stored === "unknown"
      ? null
      : stored === "board"
        ? "board"
        : "list";

  const [searchText, setSearchText] = useState(urlSearch);
  const debouncedSearch = useDebouncedValue(
    searchText.trim().slice(0, LEAD_MAX_SEARCH),
    300,
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  const columns = useColumnVisibility(
    "vista.leads.columns",
    LEAD_COLUMN_KEYS,
    LEAD_DEFAULT_HIDDEN,
  );
  const followUpDialogs = useFollowUpDialogs();
  const formDialog = useExitableDialog<{ leadId?: string }>();
  const archiveDialog = useExitableDialog<LeadListItem>();
  const unqualifyDialog = useExitableDialog<{
    lead: StatusSubject;
    to: LeadClosedStatus;
  }>();
  const { hide: hideUnqualify } = unqualifyDialog;
  // The board move waiting for the reason dialog.
  const unqualifyMove = useRef<number | null>(null);
  // The lead whose card menu started that move: focus returns to its button afterwards.
  const menuFocusId = useRef<string | null>(null);
  const reassignDialog = useExitableDialog<ReassignSnapshot>();
  const { hide: hideReassign } = reassignDialog;
  const { hide: hideForm } = formDialog;
  const { hide: hideArchive } = archiveDialog;

  // When the page is hidden (kept mounted while a record is open) its effects are cleaned up:
  // close any dialog then, so it is closed when the list is shown again.
  useEffect(
    () => () => {
      hideForm();
      hideArchive();
      hideReassign();
      hideUnqualify();
    },
    [hideForm, hideArchive, hideReassign, hideUnqualify],
  );

  // Sync the box from the URL on Back/Forward (not while the user is typing).
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch);
  if (prevUrlSearch !== urlSearch) {
    setPrevUrlSearch(urlSearch);
    const typing =
      typeof document !== "undefined" &&
      document.activeElement?.id === "lead-search";
    if (!typing && searchText.trim() !== urlSearch) setSearchText(urlSearch);
  }

  // Push the debounced search into the URL.
  useEffect(() => {
    // Only once the debounce has caught up with the box (not a stale value after re-show).
    if (debouncedSearch !== searchText.trim().slice(0, LEAD_MAX_SEARCH)) return;
    if (debouncedSearch !== urlSearch)
      setParams({ q: debouncedSearch || null });
    // Only react to the typed value, not to URL changes made elsewhere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const params: ListLeadsParams = {
    page,
    limit: pageSize,
    ...leadListApiParams(filters, urlSearch, sort),
  };

  const { data, currentData, isLoading, isError, isFetching, refetch } =
    useListLeadsQuery(params, { skip: layout !== "list" });

  // The board asks for one column at a time; the list's page and size do not apply to it.
  const {
    sourceIds,
    ownerIds,
    tagIds,
    followUps,
    createdFrom,
    createdTo,
    needsAssigning,
  } = leadFilterApiParams(filters);
  const board = useLeadBoard({
    enabled: layout === "board",
    filters: {
      search: urlSearch || undefined,
      sourceIds,
      ownerIds,
      tagIds,
      followUps,
      createdFrom,
      createdTo,
      needsAssigning,
      archived: filters.archived || undefined,
      sort,
    },
    shown:
      filters.statuses.length > 0
        ? LEAD_BOARD_STATUSES.filter((s) => filters.statuses.includes(s))
        : LEAD_BOARD_STATUSES,
  });
  // With the Export right every row can be ticked; Reassign then acts only on the rows that allow it.
  const selectable =
    (canExport
      ? currentData?.items
      : currentData?.items.filter((row) => row.actions.reassign)) ?? [];
  const selection = useRowSelection(selectable, JSON.stringify(params));
  const reassignRows = selection.selected.filter((row) => row.actions.reassign);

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

  const scope = me?.isSuperAdmin ? "COMPANY" : me?.permissions.LEADS?.scope;
  const showOwnerFilter = scope !== undefined && scope !== "OWN";
  const myId = me?.user.id;

  const rows = layout === "board" ? board.rows : (data?.items ?? []);
  const names = useSelectedFilterNames({
    module: "LEADS",
    owners: filterValues.owners,
    tags: filterValues.tags,
    myId,
    rows,
  });
  const clearFilters = () =>
    setParams({
      status: null,
      followup: null,
      source: null,
      owner: null,
      tag: null,
      added: null,
      view: null,
    });

  const filtered = Boolean(urlSearch || countActiveFilters(filters) > 0);

  function chooseLayout(next: StoredLayout) {
    selection.clear();
    storeLayout(LEADS_LAYOUT_KEY, next);
    // Search and filters stay; `setParams` drops only the page.
    setParams({ layout: next });
  }

  /**
   * Move a card to another column (drop or menu). The board hears about it first and synchronously,
   * so the card is drawn in the new column from the same render as the end of the drag.
   */
  async function moveLead(
    lead: LeadListItem,
    to: LeadStatus,
    { fromMenu = false }: { fromMenu?: boolean } = {},
  ) {
    if (
      !lead.actions.edit ||
      lead.status === "CONVERTED" ||
      to === "CONVERTED" ||
      to === lead.status ||
      board.isMoving(lead.id)
    )
      return;
    const token = board.begin(lead, to);
    if (isLeadClosed(to)) {
      // The card waits in the new column; closing the dialog without saving puts it back.
      unqualifyMove.current = token;
      // The dialog gives focus back itself; the card's button is found again once it has closed.
      menuFocusId.current = fromMenu ? lead.id : null;
      unqualifyDialog.show({ lead, to });
      return;
    }
    // The card's menu button was remounted in the new column: focus it again.
    if (fromMenu) restoreActionsFocus(lead.id);
    const result = await changeStatus(lead, { status: to });
    // Acts only on this move; a newer move of the same card is not touched.
    if (result.ok) board.saved(token, result.lead.updatedAt, result.savedAt);
    else {
      board.discard(token);
      if (fromMenu) restoreActionsFocus(lead.id);
    }
  }

  // The row menu is the same in the table and on the board cards; only the status change differs
  // (the board keeps the card where it was moved while saving).
  const boardLayout = layout === "board";
  const rowHandlers: LeadRowHandlers = {
    onEdit: (lead) => formDialog.show({ leadId: lead.id }),
    onAddFollowUp: (lead, trigger) =>
      followUpDialogs.add({ entity: "LEADS", id: lead.id, name: lead.name }, trigger),
    onReassign: (lead) => reassignDialog.show(ownerSnapshot("LEADS", [lead])),
    onArchive: (lead) => archiveDialog.show(lead),
    onUnarchive: (lead) => void unarchive(lead),
    onChangeStatus: (lead, status) =>
      boardLayout
        ? void moveLead(lead, status, { fromMenu: true })
        : void changeStatus(lead, { status }),
    onUnqualify: (lead, to) =>
      boardLayout
        ? void moveLead(lead, to, { fromMenu: true })
        : unqualifyDialog.show({ lead, to }),
  };

  const toolbar = (
    <>
      <Collapsible open={filtersOpen} onOpenChange={setFiltersOpen}>
        <div className="px-4 py-2.5 lg:px-6">
          {selection.count > 0 && layout === "list" ? (
            <SelectionBar
              count={selection.count}
              onClear={selection.clear}
              reassignable={reassignRows.length}
              onChangeOwner={() =>
                reassignDialog.show(ownerSnapshot("LEADS", reassignRows))
              }
              onExport={() => exportDialog.show("selected")}
              exportModule="LEADS"
            />
          ) : (
            <ListToolbar
              search={{
                id: "lead-search",
                label: "Search leads",
                placeholder: "Search name, email, phone or company",
                value: searchText,
                onChange: setSearchText,
              }}
              refreshLabel="Refresh leads"
              onRefresh={() =>
                layout === "board" ? board.refetchAll() : void refetch()
              }
              isRefreshing={layout === "board" ? board.isFetching : isFetching}
              actions={
                <>
                  <LayoutToggle value={layout} onChange={chooseLayout} />
                  <ImportButton entity="leads" />
                  <PermissionGate module="LEADS" action="create">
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
                      Add lead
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
                  columns={LEAD_COLUMNS}
                  isVisible={columns.isVisible}
                  onToggle={columns.setVisible}
                  onReset={columns.reset}
                  isDefault={columns.isDefault}
                />
              )}
              {layout === "board" ? null : (
                <ExportButton
                  module="LEADS"
                  disabled={!data || data.total === 0}
                  onClick={() => exportDialog.show()}
                />
              )}
            </ListToolbar>
          )}
        </div>
        <LeadFilterPanel
          values={filterValues}
          names={names}
          showOwnerFilter={showOwnerFilter}
          myId={myId}
          total={layout === "board" ? board.total : data?.total}
          isUpdating={layout === "board" ? board.isFetching : isFetching}
          setParams={setParams}
          onClearAll={clearFilters}
        />
      </Collapsible>
      {filtersOpen ? null : (
        <LeadFilterChips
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

  return (
    <>
      <ListPageLayout toolbar={toolbar} footer={footer} stickyToolbar>
        {layout === null ? (
          <div
            aria-busy="true"
            aria-label="Loading leads"
            className="flex flex-col gap-2 p-4 lg:p-6"
          >
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-11 w-full" />
            ))}
          </div>
        ) : layout === "board" ? (
          <LeadBoard
            board={board}
            dragEnabled={!filters.archived}
            onMove={(lead, to) => void moveLead(lead, to)}
            handlers={rowHandlers}
          />
        ) : isLoading || (pastEnd && !isError) ? (
          <div
            aria-busy="true"
            aria-label="Loading leads"
            className="flex flex-col gap-2 p-4 lg:p-6"
          >
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-11 w-full" />
            ))}
          </div>
        ) : isError ? (
          <div className="flex flex-col gap-3 p-4 lg:p-6">
            <Alert variant="destructive">
              <AlertTitle>Leads could not be loaded</AlertTitle>
              <AlertDescription>
                Something went wrong. Try again.
              </AlertDescription>
            </Alert>
            <div>
              <Button
                variant="secondary"
                onClick={() => refetch()}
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
                {filtered ? "No leads match these filters." : "No leads yet."}
              </p>
              {filtered ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearchText("");
                    setParams({
                      q: null,
                      status: null,
                      followup: null,
                      source: null,
                      owner: null,
                      tag: null,
                      added: null,
                      view: null,
                    });
                  }}
                >
                  Clear filters
                </Button>
              ) : (
                <PermissionGate module="LEADS" action="create">
                  <Button onClick={() => formDialog.show({})}>Add lead</Button>
                </PermissionGate>
              )}
            </div>
          </div>
        ) : data ? (
          <LeadTable
            leads={data.items}
            selectableIds={selectable.map(({ id }) => id)}
            selection={selection}
            sort={sort}
            onSort={(next) =>
              setParams({ sort: next === LEAD_DEFAULT_SORT ? null : next })
            }
            {...rowHandlers}
            isVisible={columns.isVisible}
          />
        ) : null}
      </ListPageLayout>

      <LeadFormSheet
        open={formDialog.open}
        session={formDialog.session}
        openedAt={formDialog.openedAt}
        leadId={formDialog.value?.leadId}
        onClose={formDialog.hide}
        onExited={formDialog.clear}
        onCreated={(created: LeadDetail) => router.push(`/leads/${created.id}`)}
      />
      <ReassignDialog dialog={reassignDialog} onMoved={selection.clear} />
      <ExportDialog
        config={LEADS_EXPORT_CONFIG}
        open={exportDialog.open}
        onOpenChange={exportDialog.onOpenChange}
        pageParams={searchParams}
        selectedIds={selection.selected.map((row) => row.id)}
        initialRows={exportDialog.rows}
      />
      {followUpDialogs.dialogs}
      <UnqualifyLeadDialog
        open={unqualifyDialog.open}
        session={unqualifyDialog.session}
        lead={unqualifyDialog.value?.lead ?? null}
        to={unqualifyDialog.value?.to ?? "UNQUALIFIED"}
        onClose={() => {
          unqualifyDialog.hide();
          // Closed without saving: the card goes back to its column.
          if (unqualifyMove.current !== null)
            board.cancelUnsaved(unqualifyMove.current);
          unqualifyMove.current = null;
        }}
        onSaved={(saved, savedAt) => {
          if (unqualifyMove.current !== null)
            board.saved(unqualifyMove.current, saved.updatedAt, savedAt);
          // Released here: `onClose` follows at once and must not cancel a saved move.
          unqualifyMove.current = null;
        }}
        onExited={() => {
          unqualifyDialog.clear();
          // After the dialog's own focus return: the card was drawn or put back meanwhile.
          if (menuFocusId.current) restoreActionsFocus(menuFocusId.current);
          menuFocusId.current = null;
        }}
      />
      <ArchiveLeadDialog
        open={archiveDialog.open}
        lead={archiveDialog.value}
        onClose={archiveDialog.hide}
        onExited={archiveDialog.clear}
      />
    </>
  );
}
