"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChoiceButtons } from "@/components/common/ChoiceButtons";
import {
  ListPagination,
  PAGE_SIZE_OPTIONS,
} from "@/components/common/ListPagination";
import { ListToolbar } from "@/components/common/ListToolbar";
import {
  ArchiveTemplateDialog,
  DuplicateTemplateDialog,
  NewTemplateDialog,
} from "@/components/settings/quotation-templates/TemplateDialogs";
import { QuotationTemplateTable } from "@/components/settings/quotation-templates/QuotationTemplateTable";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { parsePage, useUrlQuery } from "@/hooks/useUrlQuery";
import { isApiError } from "@/lib/api-error";
import {
  useListQuotationTemplatesQuery,
  useMakeDefaultQuotationTemplateMutation,
  useUnarchiveQuotationTemplateMutation,
} from "@/store/api/quotationTemplatesApi";
import type {
  QuotationTemplateListItem,
  QuotationTemplateSort,
} from "@/types";

const DEFAULT_PAGE_SIZE = 50;
const MAX_SEARCH = 100;
const SORTS: QuotationTemplateSort[] = ["name", "-name", "updatedAt", "-updatedAt"];

const VIEWS = [
  { value: "ACTIVE", label: "Active" },
  { value: "ARCHIVED", label: "Archived" },
] as const;

function parseSize(value: string | null): number {
  const n = Number(value);
  return PAGE_SIZE_OPTIONS.some((o) => o === n) ? n : DEFAULT_PAGE_SIZE;
}

/**
 * Settings > Quotation templates: search, the Active / Archived switch, New template, and the
 * templates in a dense table. Search, view, sort and page live in the URL. The server adds the two
 * standard templates the first time a company creates one, so an empty list offers New template.
 */
export function QuotationTemplatesManagement() {
  const router = useRouter();
  const { searchParams, setParams } = useUrlQuery();
  const urlSearch = (searchParams.get("q") ?? "").slice(0, MAX_SEARCH);
  const view: "ACTIVE" | "ARCHIVED" =
    searchParams.get("view") === "archived" ? "ARCHIVED" : "ACTIVE";
  const sortParam = searchParams.get("sort");
  const sort = SORTS.find((s) => s === sortParam);
  const pageSize = parseSize(searchParams.get("size"));
  const page = parsePage(searchParams.get("page"));

  const [searchText, setSearchText] = useState(urlSearch);
  const debouncedSearch = useDebouncedValue(searchText.trim().slice(0, MAX_SEARCH), 300);
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch);
  if (prevUrlSearch !== urlSearch) {
    setPrevUrlSearch(urlSearch);
    const typing =
      typeof document !== "undefined" &&
      document.activeElement?.id === "template-search";
    if (!typing && searchText.trim() !== urlSearch) setSearchText(urlSearch);
  }
  useEffect(() => {
    if (debouncedSearch !== searchText.trim().slice(0, MAX_SEARCH)) return;
    if (debouncedSearch !== urlSearch) setParams({ q: debouncedSearch || null });
    // Only react to the typed value, not to URL changes made elsewhere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const { data, currentData, isLoading, isError, isFetching, refetch } =
    useListQuotationTemplatesQuery({
      page,
      limit: pageSize,
      search: urlSearch || undefined,
      view,
      ...(sort ? { sort } : {}),
    });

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

  const newDialog = useExitableDialog<true>();
  const duplicateDialog = useExitableDialog<QuotationTemplateListItem>();
  const archiveDialog = useExitableDialog<QuotationTemplateListItem>();
  const { hide: hideNew } = newDialog;
  const { hide: hideDuplicate } = duplicateDialog;
  const { hide: hideArchive } = archiveDialog;
  useEffect(
    () => () => {
      hideNew();
      hideDuplicate();
      hideArchive();
    },
    [hideNew, hideDuplicate, hideArchive],
  );
  const [makeDefault] = useMakeDefaultQuotationTemplateMutation();
  const [unarchive] = useUnarchiveQuotationTemplateMutation();
  const [working, setWorking] = useState(false);

  async function run(action: () => Promise<unknown>, done: string) {
    if (working) return;
    setWorking(true);
    try {
      await action();
      toast.success(done);
    } catch (failure) {
      toast.error(
        isApiError(failure)
          ? failure.message
          : "Something went wrong. Try again.",
      );
    } finally {
      setWorking(false);
    }
  }

  const open = (id: string) => router.push(`/settings/quotation-templates/${id}`);
  const filtered = Boolean(urlSearch);

  let content;
  if (isLoading || (pastEnd && !isError)) {
    content = (
      <div
        aria-busy="true"
        aria-label="Loading templates"
        className="flex flex-col gap-2"
      >
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  } else if (isError && !data) {
    content = (
      <div className="flex flex-col gap-3">
        <Alert variant="destructive">
          <AlertTitle>The templates could not be loaded</AlertTitle>
          <AlertDescription>Something went wrong. Try again.</AlertDescription>
        </Alert>
        <div>
          <Button variant="secondary" onClick={() => void refetch()} disabled={isFetching}>
            Retry
          </Button>
        </div>
      </div>
    );
  } else if (data && data.items.length === 0) {
    content = (
      <div className="flex flex-col items-start gap-3 py-6">
        <p className="text-sm text-muted-foreground">
          {filtered
            ? "No templates match this search"
            : view === "ARCHIVED"
              ? "No archived templates"
              : "No templates yet"}
        </p>
        {filtered ? (
          <Button
            variant="secondary"
            onClick={() => {
              setSearchText("");
              setParams({ q: null });
            }}
          >
            Clear search
          </Button>
        ) : view === "ACTIVE" ? (
          <Button onClick={() => newDialog.show(true)}>New template</Button>
        ) : null}
      </div>
    );
  } else if (data) {
    content = (
      <div className="grid gap-3">
        {isError ? (
          <Alert variant="destructive">
            <AlertTitle>The templates could not be refreshed</AlertTitle>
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
        <QuotationTemplateTable
          templates={data.items}
          sort={sort ?? "name"}
          busy={working}
          onSort={(next) => setParams({ sort: next })}
          onDuplicate={(template) => duplicateDialog.show(template)}
          onMakeDefault={(template) =>
            void run(
              () => makeDefault({ id: template.id, version: template.updatedAt }).unwrap(),
              `${template.name} is now the default`,
            )
          }
          onArchive={(template) => archiveDialog.show(template)}
          onUnarchive={(template) =>
            void run(
              () => unarchive({ id: template.id, version: template.updatedAt }).unwrap(),
              `${template.name} unarchived`,
            )
          }
        />
        <ListPagination
          page={data.page}
          limit={data.limit}
          total={data.total}
          isFetching={isFetching}
          onLimitChange={(next) =>
            setParams({ size: next === DEFAULT_PAGE_SIZE ? null : String(next) })
          }
          onPageChange={(next) => setParams({ page: next > 1 ? String(next) : null })}
        />
      </div>
    );
  } else {
    content = null;
  }

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        Templates set the look and the standard text of quotations: sections, brand
        colours, images and the pricing table. A quotation copies its template when it
        is made.
      </p>
      <ListToolbar
        search={{
          id: "template-search",
          label: "Search templates",
          placeholder: "Search templates",
          value: searchText,
          onChange: setSearchText,
        }}
        refreshLabel="Refresh templates"
        onRefresh={() => void refetch()}
        isRefreshing={isFetching}
        actions={
          <Button type="button" onClick={() => newDialog.show(true)}>
            New template
          </Button>
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground" id="template-view-label">
            Templates:
          </span>
          <ChoiceButtons<"ACTIVE" | "ARCHIVED">
            label="Templates"
            options={VIEWS}
            value={view}
            onChange={(next) =>
              setParams({ view: next === "ARCHIVED" ? "archived" : null })
            }
          />
        </div>
      </ListToolbar>
      {content}

      <NewTemplateDialog
        open={newDialog.open}
        session={newDialog.session}
        onClose={newDialog.hide}
        onExited={newDialog.clear}
        onCreated={(template) => open(template.id)}
      />
      <DuplicateTemplateDialog
        open={duplicateDialog.open}
        session={duplicateDialog.session}
        template={duplicateDialog.value}
        onClose={duplicateDialog.hide}
        onExited={duplicateDialog.clear}
        onDuplicated={(template) => open(template.id)}
      />
      <ArchiveTemplateDialog
        open={archiveDialog.open}
        session={archiveDialog.session}
        template={archiveDialog.value}
        onClose={archiveDialog.hide}
        onExited={archiveDialog.clear}
      />
    </div>
  );
}
