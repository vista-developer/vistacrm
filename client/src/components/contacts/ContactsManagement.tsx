"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon } from "@hugeicons/core-free-icons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Collapsible } from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ImportButton } from "@/components/imports/ImportButton";
import { ColumnsMenu } from "@/components/common/ColumnsMenu";
import { FilterPanelTrigger } from "@/components/common/FilterPanel";
import {
  ListPagination,
  PAGE_SIZE_OPTIONS,
} from "@/components/common/ListPagination";
import { ListToolbar } from "@/components/common/ListToolbar";
import { ListPageLayout } from "@/components/layout/ListPageLayout";
import { ArchiveContactDialog } from "@/components/contacts/ArchiveContactDialog";
import { ContactFormSheet } from "@/components/contacts/ContactFormSheet";
import {
  ContactFilterChips,
  ContactFilterPanel,
  NO_COMPANY,
  countActiveFilters,
  readContactFilters,
  CONTACT_MAX_SEARCH,
  CONTACT_DEFAULT_SORT,
  parseContactSort,
  contactListApiParams,
} from "@/components/contacts/ContactFilters";
import {
  CONTACT_COLUMNS,
  CONTACT_COLUMN_KEYS,
  ContactTable,
} from "@/components/contacts/ContactTable";
import { useColumnVisibility } from "@/hooks/useColumnVisibility";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { ReassignDialog } from "@/components/ownership/ReassignDialog";
import { ownerSnapshot, type ReassignSnapshot } from "@/lib/ownership";
import { ExportButton } from "@/components/common/ExportButton";
import { ExportDialog } from "@/components/common/ExportDialog";
import { SelectionBar } from "@/components/common/SelectionBar";
import { useContactsExportConfig } from "@/components/contacts/contact-export";
import { useExportDialog } from "@/hooks/useExportDialog";
import { useRowSelection } from "@/hooks/useRowSelection";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { usePermission } from "@/hooks/usePermission";
import { useUnarchiveContact } from "@/hooks/useUnarchiveContact";
import { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import { parsePage, useUrlQuery } from "@/hooks/useUrlQuery";
import { useGetMeQuery } from "@/store/api/authApi";
import { useListContactsQuery } from "@/store/api/contactsApi";
import type {
  ContactDetail,
  ContactSummary,
  ListContactsParams,
} from "@/types";

const DEFAULT_PAGE_SIZE = 25;

function parseSize(value: string | null): number {
  const n = Number(value);
  return PAGE_SIZE_OPTIONS.some((o) => o === n) ? n : DEFAULT_PAGE_SIZE;
}

export function ContactsManagement() {
  const router = useRouter();
  const { searchParams, latestParams, setParams } = useUrlQuery();
  const { data: me } = useGetMeQuery();
  const { unarchive } = useUnarchiveContact();
  const canViewAccounts = usePermission("ACCOUNTS", "view");
  const canExport = usePermission("CONTACTS", "export");
  const exportDialog = useExportDialog();
  const exportConfig = useContactsExportConfig();

  const urlSearch = (searchParams.get("q") ?? "").slice(0, CONTACT_MAX_SEARCH);
  // The query uses committed values; the filter panel uses the latest ones, so ticks show at once.
  const filters = readContactFilters(searchParams, canViewAccounts);
  const filterValues = readContactFilters(latestParams, canViewAccounts);
  const sort = parseContactSort(searchParams.get("sort"));
  const pageSize = parseSize(searchParams.get("size"));
  const page = parsePage(searchParams.get("page"));

  const [searchText, setSearchText] = useState(urlSearch);
  const debouncedSearch = useDebouncedValue(
    searchText.trim().slice(0, CONTACT_MAX_SEARCH),
    300,
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  const columns = useColumnVisibility(
    "vista.contacts.columns",
    CONTACT_COLUMN_KEYS,
  );
  const formDialog = useExitableDialog<{ contactId?: string }>();
  const archiveDialog = useExitableDialog<ContactSummary>();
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
    },
    [hideForm, hideArchive, hideReassign],
  );

  // Sync the box from the URL on Back/Forward (not while the user is typing).
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch);
  if (prevUrlSearch !== urlSearch) {
    setPrevUrlSearch(urlSearch);
    const typing =
      typeof document !== "undefined" &&
      document.activeElement?.id === "contact-search";
    if (!typing && searchText.trim() !== urlSearch) setSearchText(urlSearch);
  }

  // Push the debounced search into the URL.
  useEffect(() => {
    // Only once the debounce has caught up with the box (not a stale value after re-show).
    if (debouncedSearch !== searchText.trim().slice(0, CONTACT_MAX_SEARCH))
      return;
    if (debouncedSearch !== urlSearch)
      setParams({ q: debouncedSearch || null });
    // Only react to the typed value, not to URL changes made elsewhere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const params: ListContactsParams = {
    page,
    limit: pageSize,
    ...contactListApiParams(filters, urlSearch, sort),
  };

  const { data, currentData, isLoading, isError, isFetching, refetch } =
    useListContactsQuery(params);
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

  const scope = me?.isSuperAdmin ? "COMPANY" : me?.permissions.CONTACTS?.scope;
  const showOwnerFilter = scope !== undefined && scope !== "OWN";
  const myId = me?.user.id;

  const rows = data?.items ?? [];
  const names = useSelectedFilterNames({
    module: "CONTACTS",
    owners: filterValues.owners,
    tags: filterValues.tags,
    companies: filterValues.companies.filter((c) => c !== NO_COMPANY),
    canLookupCompanies: canViewAccounts,
    myId,
    rows,
  });
  const clearFilters = () =>
    setParams({
      company: null,
      role: null,
      owner: null,
      tag: null,
      view: null,
    });

  const filtered = Boolean(urlSearch || countActiveFilters(filters) > 0);

  const toolbar = (
    <>
      <Collapsible open={filtersOpen} onOpenChange={setFiltersOpen}>
        <div className="px-4 py-2.5 lg:px-6">
          {selection.count > 0 ? (
            <SelectionBar
              count={selection.count}
              onClear={selection.clear}
              reassignable={reassignRows.length}
              onChangeOwner={() =>
                reassignDialog.show(ownerSnapshot("CONTACTS", reassignRows))
              }
              onExport={() => exportDialog.show("selected")}
              exportModule="CONTACTS"
            />
          ) : (
            <ListToolbar
              search={{
                id: "contact-search",
                label: "Search contacts",
                placeholder: "Search name, email, phone or company",
                value: searchText,
                onChange: setSearchText,
              }}
              refreshLabel="Refresh contacts"
              onRefresh={() => void refetch()}
              isRefreshing={isFetching}
              actions={
                <>
                  <ImportButton entity="contacts" />
                  <PermissionGate module="CONTACTS" action="create">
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
                      New contact
                    </Button>
                  </PermissionGate>
                </>
              }
            >
              <FilterPanelTrigger
                activeCount={countActiveFilters(filterValues)}
              />
              <ColumnsMenu
                columns={CONTACT_COLUMNS}
                isVisible={columns.isVisible}
                onToggle={columns.setVisible}
                onReset={columns.reset}
                isDefault={columns.isDefault}
              />
              <ExportButton
                module="CONTACTS"
                disabled={!data || data.total === 0}
                onClick={() => exportDialog.show()}
              />
            </ListToolbar>
          )}
        </div>
        <ContactFilterPanel
          values={filterValues}
          names={names}
          canFilterByCompany={canViewAccounts}
          showOwnerFilter={showOwnerFilter}
          myId={myId}
          total={data?.total}
          isUpdating={isFetching}
          setParams={setParams}
          onClearAll={clearFilters}
        />
      </Collapsible>
      {filtersOpen ? null : (
        <ContactFilterChips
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
    <>
      <ListPageLayout toolbar={toolbar} footer={footer} stickyToolbar>
        {isLoading || (pastEnd && !isError) ? (
          <div
            aria-busy="true"
            aria-label="Loading contacts"
            className="flex flex-col gap-2 p-4 lg:p-6"
          >
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-11 w-full" />
            ))}
          </div>
        ) : isError ? (
          <div className="flex flex-col gap-3 p-4 lg:p-6">
            <Alert variant="destructive">
              <AlertTitle>Contacts could not be loaded</AlertTitle>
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
            <div className="flex flex-col items-start gap-3 rounded-xl bg-muted/40 p-6">
              <p className="text-sm text-muted-foreground">
                {filtered
                  ? "No contacts match these filters."
                  : "No contacts yet."}
              </p>
              {filtered ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearchText("");
                    setParams({
                      q: null,
                      company: null,
                      role: null,
                      owner: null,
                      tag: null,
                      view: null,
                    });
                  }}
                >
                  Clear filters
                </Button>
              ) : (
                <PermissionGate module="CONTACTS" action="create">
                  <Button onClick={() => formDialog.show({})}>
                    New contact
                  </Button>
                </PermissionGate>
              )}
            </div>
          </div>
        ) : data ? (
          <ContactTable
            contacts={data.items}
            selectableIds={selectable.map(({ id }) => id)}
            selection={selection}
            onReassign={(row) =>
              reassignDialog.show(ownerSnapshot("CONTACTS", [row]))
            }
            sort={sort}
            onSort={(next) =>
              setParams({ sort: next === CONTACT_DEFAULT_SORT ? null : next })
            }
            onEdit={(contact) => formDialog.show({ contactId: contact.id })}
            onArchive={(contact) => archiveDialog.show(contact)}
            onUnarchive={(contact) => void unarchive(contact)}
            isVisible={columns.isVisible}
          />
        ) : null}
      </ListPageLayout>

      <ContactFormSheet
        open={formDialog.open}
        session={formDialog.session}
        openedAt={formDialog.openedAt}
        contactId={formDialog.value?.contactId}
        onClose={formDialog.hide}
        onExited={formDialog.clear}
        onCreated={(created: ContactDetail) =>
          router.push(`/contacts/${created.id}`)
        }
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
      <ArchiveContactDialog
        open={archiveDialog.open}
        contact={archiveDialog.value}
        onClose={archiveDialog.hide}
        onExited={archiveDialog.clear}
      />
    </>
  );
}
