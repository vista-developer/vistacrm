"use client";

import type { ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ListToolbar } from "@/components/common/ListToolbar";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { usePermission } from "@/hooks/usePermission";
import type { Paginated } from "@/types";

/** What the page needs from a list query. */
export type CatalogListState<T> = {
  currentData: Paginated<T> | undefined;
  isLoading: boolean;
  isError: boolean;
  isFetching: boolean;
  refetch: () => void;
};

/**
 * The frame of the Services and Packages pages: hint and Add button, loading, error and empty
 * states, the list (`renderTable`), the read-only line and the closed "Archived" section, which
 * loads its list only once it is opened. The page owns the queries, dialogs and handlers.
 */
export function CatalogListView<T extends { id: string }>({
  plural,
  hint,
  emptyText,
  addLabel,
  announcement,
  active,
  items,
  archived,
  archivedOpen,
  onArchivedOpenChange,
  onAdd,
  renderTable,
}: {
  /** Lower case, for labels: "services". */
  plural: string;
  hint: string;
  emptyText: string;
  addLabel: string;
  announcement: string;
  active: CatalogListState<T>;
  /** The active items in the order to show (a pending drop included). */
  items: T[];
  archived: CatalogListState<T>;
  archivedOpen: boolean;
  onArchivedOpenChange: (open: boolean) => void;
  onAdd: () => void;
  renderTable: (items: T[], archived: boolean) => ReactNode;
}) {
  const canEdit = usePermission("CATALOG", "edit");
  const { currentData, isLoading, isError, isFetching, refetch } = active;
  const title = plural.charAt(0).toUpperCase() + plural.slice(1);
  const archivedItems = archived.currentData?.items ?? [];
  const archivedTotal = archived.currentData?.total;

  const addButton = (
    <PermissionGate module="CATALOG" action="create">
      <Button type="button" size="sm" className="max-md:h-11" onClick={onAdd}>
        <HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />
        {addLabel}
      </Button>
    </PermissionGate>
  );

  return (
    <div className="flex flex-col gap-4">
      <ListToolbar
        refreshLabel={`Refresh ${plural}`}
        onRefresh={() => void refetch()}
        isRefreshing={isFetching}
        actions={addButton}
      />
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">{hint}</p>
        <p role="status" className="min-h-5 text-sm text-muted-foreground">
          {announcement}
        </p>
      </div>

      {isError && currentData ? (
        <Alert variant="destructive">
          <AlertTitle>{title} could not be refreshed</AlertTitle>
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

      {isLoading || (!currentData && !isError && isFetching) ? (
        <div
          aria-busy="true"
          aria-label={`Loading ${plural}`}
          className="flex flex-col gap-2"
        >
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      ) : isError && !currentData ? (
        <div className="flex flex-col gap-3">
          <Alert variant="destructive">
            <AlertTitle>{title} could not be loaded</AlertTitle>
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
      ) : currentData && items.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl bg-muted/40 p-6">
          <p className="text-sm text-muted-foreground">{emptyText}</p>
          <PermissionGate module="CATALOG" action="create">
            <Button onClick={onAdd}>
              <HugeiconsIcon
                icon={Add01Icon}
                strokeWidth={2}
                data-icon="inline-start"
              />
              {addLabel}
            </Button>
          </PermissionGate>
        </div>
      ) : currentData ? (
        renderTable(items, false)
      ) : null}

      {currentData && !canEdit ? (
        <p className="text-sm text-muted-foreground">
          You can see the catalog. Ask an admin to change it.
        </p>
      ) : null}

      {currentData ? (
        <ArchivedSection
          title={title}
          open={archivedOpen}
          onOpenChange={onArchivedOpenChange}
          total={archivedTotal}
          state={archived}
        >
          {archivedItems.length > 0 ? renderTable(archivedItems, true) : null}
        </ArchivedSection>
      ) : null}
    </div>
  );
}

function ArchivedSection<T>({
  title,
  open,
  onOpenChange,
  total,
  state,
  children,
}: {
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  total: number | undefined;
  state: CatalogListState<T>;
  children: ReactNode;
}) {
  // Hidden when there are none; before it was ever opened the count is not known, so it shows.
  if (total === 0 && !open) return null;
  return (
    <Collapsible open={open} onOpenChange={onOpenChange}>
      <CollapsibleTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="group/archived -ms-2.5"
          />
        }
      >
        {total === undefined ? "Archived" : `Archived (${total})`}
        <HugeiconsIcon
          icon={ArrowDown01Icon}
          strokeWidth={2}
          data-icon="inline-end"
          aria-hidden
          className="motion-safe:transition-transform group-aria-expanded/archived:rotate-180"
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        {state.isLoading || (state.isFetching && !state.currentData) ? (
          <div
            aria-busy="true"
            aria-label={`Loading archived ${title.toLowerCase()}`}
            className="flex flex-col gap-2 pt-2"
          >
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-11 w-full" />
            ))}
          </div>
        ) : state.isError && !state.currentData ? (
          <div className="flex flex-wrap items-center gap-3 pt-2 text-sm text-destructive" role="alert">
            Archived {title.toLowerCase()} could not be loaded.
            <Button size="sm" variant="secondary" onClick={() => void state.refetch()}>
              Retry
            </Button>
          </div>
        ) : total === 0 ? (
          <p className="pt-2 text-sm text-muted-foreground">
            Nothing is archived.
          </p>
        ) : (
          children
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
