"use client";

import { useEffect, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon } from "@hugeicons/core-free-icons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ListPagination } from "@/components/common/ListPagination";
import { ListToolbar } from "@/components/common/ListToolbar";
import { DeleteTagDialog } from "@/components/tags/DeleteTagDialog";
import { MergeTagDialog } from "@/components/tags/MergeTagDialog";
import { TagFormDialog } from "@/components/tags/TagFormDialog";
import { TagTable } from "@/components/tags/TagTable";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { parsePage, useUrlQuery } from "@/hooks/useUrlQuery";
import { useListTagsQuery } from "@/store/api/tagsApi";
import type { ManagedTag, TagSort } from "@/types";

const PAGE_SIZE = 50;
const MAX_SEARCH = 40;

export function TagsManagement() {
  const { searchParams, setParams, clear } = useUrlQuery();
  const urlSearch = (searchParams.get("q") ?? "").slice(0, MAX_SEARCH);
  const page = parsePage(searchParams.get("page"));
  const sort: TagSort = searchParams.get("sort") === "-name" ? "-name" : "name";

  const [searchText, setSearchText] = useState(urlSearch);
  const debouncedSearch = useDebouncedValue(
    searchText.trim().slice(0, MAX_SEARCH),
    300,
  );

  const formDialog = useExitableDialog<{ tag: ManagedTag | null }>();
  const mergeDialog = useExitableDialog<ManagedTag>();
  const deleteDialog = useExitableDialog<ManagedTag>();
  const { hide: hideForm } = formDialog;
  const { hide: hideMerge } = mergeDialog;
  const { hide: hideDelete } = deleteDialog;

  // The page can stay mounted but hidden; close any dialog when it is hidden, so it is closed
  // when the page is shown again.
  useEffect(
    () => () => {
      hideForm();
      hideMerge();
      hideDelete();
    },
    [hideForm, hideMerge, hideDelete],
  );

  // Sync the box from the URL on Back/Forward (not while the user is typing).
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch);
  if (prevUrlSearch !== urlSearch) {
    setPrevUrlSearch(urlSearch);
    const typing =
      typeof document !== "undefined" &&
      document.activeElement?.id === "tag-search";
    if (!typing && searchText.trim() !== urlSearch) setSearchText(urlSearch);
  }

  // Push the debounced search into the URL.
  useEffect(() => {
    // Only once the debounce has caught up with the box (not a stale value after re-show).
    if (debouncedSearch !== searchText.trim().slice(0, MAX_SEARCH)) return;
    if (debouncedSearch !== urlSearch)
      setParams({ q: debouncedSearch || null });
    // Only react to the typed value, not to URL changes made elsewhere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  // Counts change when records are tagged elsewhere, so always fetch fresh on arrival.
  // `currentData`, not `data`: a result for another page or search would mislead.
  const { currentData, isError, isFetching, refetch } = useListTagsQuery(
    {
      page,
      limit: PAGE_SIZE,
      search: urlSearch || undefined,
      sort,
    },
    { refetchOnMountOrArgChange: true },
  );

  // A page past the end (deleted the last row, or ?page=9): go to the last valid page.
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

  const tags = currentData?.items ?? [];
  const canMerge = tags[0]?.actions.merge === true;

  const addButton = (
    <Button
      type="button"
      size="sm"
      className="max-md:h-11"
      onClick={() => formDialog.show({ tag: null })}
    >
      <HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />
      Add tag
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      <ListToolbar
        search={{
          id: "tag-search",
          label: "Search tags",
          placeholder: "Search tags",
          value: searchText,
          onChange: setSearchText,
        }}
        refreshLabel="Refresh tags"
        onRefresh={() => void refetch()}
        isRefreshing={isFetching}
        actions={addButton}
      />

      {isError && currentData ? (
        <Alert variant="destructive">
          <AlertTitle>Tags could not be refreshed</AlertTitle>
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
      ) : null}

      {isError && !currentData ? (
        <div className="flex flex-col gap-3">
          <Alert variant="destructive">
            <AlertTitle>Tags could not be loaded</AlertTitle>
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
      ) : !currentData || pastEnd ? (
        <div
          aria-busy="true"
          aria-label="Loading tags"
          className="flex flex-col gap-2"
        >
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      ) : tags.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl bg-muted/40 p-6">
          <p className="text-sm text-muted-foreground">
            {urlSearch
              ? "No tags match this search."
              : "No tags yet. Add the tags your team can choose from."}
          </p>
          {urlSearch ? (
            <Button
              variant="secondary"
              onClick={() => {
                setSearchText("");
                clear();
              }}
            >
              Clear search
            </Button>
          ) : (
            <Button onClick={() => formDialog.show({ tag: null })}>
              <HugeiconsIcon
                icon={Add01Icon}
                strokeWidth={2}
                data-icon="inline-start"
              />
              Add tag
            </Button>
          )}
        </div>
      ) : (
        <>
          <TagTable
            tags={tags}
            sort={sort}
            onSort={(next) => setParams({ sort: next === "name" ? null : next })}
            onEdit={(tag) => formDialog.show({ tag })}
            onMerge={(tag) => mergeDialog.show(tag)}
            onDelete={(tag) => deleteDialog.show(tag)}
          />
          <p className="text-sm text-muted-foreground">
            {canMerge
              ? "Numbers include archived records."
              : "Numbers include only records you can see."}
          </p>
          <ListPagination
            page={currentData.page}
            limit={currentData.limit}
            total={currentData.total}
            isFetching={isFetching}
            onPageChange={(next) =>
              setParams({ page: next > 1 ? String(next) : null })
            }
          />
        </>
      )}

      <TagFormDialog
        open={formDialog.open}
        session={formDialog.session}
        tag={formDialog.value?.tag ?? null}
        onClose={formDialog.hide}
        onExited={formDialog.clear}
      />
      <MergeTagDialog
        open={mergeDialog.open}
        session={mergeDialog.session}
        tag={mergeDialog.value}
        onClose={mergeDialog.hide}
        onExited={mergeDialog.clear}
      />
      <DeleteTagDialog
        open={deleteDialog.open}
        session={deleteDialog.session}
        tag={deleteDialog.value}
        onClose={deleteDialog.hide}
        onExited={deleteDialog.clear}
        onMergeInstead={(tag) => {
          deleteDialog.hide();
          mergeDialog.show(tag);
        }}
      />
    </div>
  );
}
