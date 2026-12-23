"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon } from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ListToolbar } from "@/components/common/ListToolbar";
import { DeleteLeadSourceDialog } from "@/components/lead-sources/DeleteLeadSourceDialog";
import { LeadSourceFormDialog } from "@/components/lead-sources/LeadSourceFormDialog";
import {
  LeadSourceTable,
  leadSourceActionsId,
  leadSourceHandleId,
} from "@/components/lead-sources/LeadSourceTable";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { usePendingOrder } from "@/hooks/usePendingOrder";
import { isApiError } from "@/lib/api-error";
import {
  useListLeadSourcesQuery,
  useOrderLeadSourcesMutation,
  useUpdateLeadSourceMutation,
} from "@/store/api/leadSourcesApi";
import type { LeadSource } from "@/types";

function errorMessage(err: unknown): string {
  return isApiError(err) ? err.message : "Something went wrong. Try again.";
}

export function LeadSourcesManagement() {
  const { data, currentData, isLoading, isError, isFetching, refetch } =
    useListLeadSourcesQuery();
  const [orderSources] = useOrderLeadSourcesMutation();
  const [updateSource] = useUpdateLeadSourceMutation();

  const formDialog = useExitableDialog<{ source: LeadSource | null }>();
  const deleteDialog = useExitableDialog<LeadSource>();
  const { hide: hideForm } = formDialog;
  const { hide: hideDelete } = deleteDialog;

  // The page can stay mounted but hidden; close any dialog when it is hidden, so it is closed
  // when the page is shown again.
  useEffect(
    () => () => {
      hideForm();
      hideDelete();
    },
    [hideForm, hideDelete],
  );

  // One change at a time. Saving a new order updates the list at once, so the next move starts
  // from the order the person sees; it waits only for this save to finish.
  const working = useRef(false);
  const [busy, setBusy] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const finish = useCallback(() => {
    working.current = false;
    setBusy(false);
  }, []);

  // The order just dropped is kept until the cached list has caught up (see usePendingOrder).
  const cached = useMemo(() => currentData?.items ?? [], [currentData]);
  const { items: sources, begin, settle } = usePendingOrder(cached);

  /** Move `source` to `to`, then give focus back to the control that was used. */
  async function reorder(source: LeadSource, to: number, focusElementId: string) {
    // Not while a fetch is running: it could land after the save and show the old order.
    if (working.current || isFetching) return;
    const from = sources.findIndex((s) => s.id === source.id);
    if (from < 0 || to < 0 || to >= sources.length || to === from) return;
    working.current = true;
    const ids = sources.map((s) => s.id);
    ids.splice(to, 0, ...ids.splice(from, 1));
    // Before any await, so it lands in the same render as the end of the drag.
    begin(ids);
    setBusy(true);
    try {
      await orderSources(ids).unwrap();
      setAnnouncement(`${source.name} moved to position ${to + 1}`);
      settle("saved");
    } catch (err) {
      settle("failed");
      // A failed save puts the old order back and refetches the list (a stale order is a 409).
      toast.error(errorMessage(err));
    } finally {
      finish();
      // The row moved in the DOM, so focus can be lost.
      window.requestAnimationFrame(() =>
        document.getElementById(focusElementId)?.focus(),
      );
    }
  }

  function move(source: LeadSource, direction: -1 | 1) {
    const from = sources.findIndex((s) => s.id === source.id);
    void reorder(source, from + direction, leadSourceActionsId(source.id));
  }

  async function toggleActive(source: LeadSource) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      await updateSource({ id: source.id, isActive: !source.isActive }).unwrap();
      toast.success(
        source.isActive
          ? `${source.name} deactivated`
          : `${source.name} activated`,
      );
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      finish();
    }
  }

  const addButton = (
    <Button
      type="button"
      size="sm"
      className="max-md:h-11"
      onClick={() => formDialog.show({ source: null })}
    >
      <HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />
      Add source
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      <ListToolbar
        refreshLabel="Refresh lead sources"
        onRefresh={() => void refetch()}
        isRefreshing={isFetching}
        actions={addButton}
      />
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">
          Staff see active sources in this order when they add a lead.
        </p>
        <p role="status" className="min-h-5 text-sm text-muted-foreground">
          {announcement}
        </p>
      </div>

      {isError && currentData ? (
        <Alert variant="destructive">
          <AlertTitle>Lead sources could not be refreshed</AlertTitle>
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
          aria-label="Loading lead sources"
          className="flex flex-col gap-2"
        >
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      ) : isError && !data ? (
        <div className="flex flex-col gap-3">
          <Alert variant="destructive">
            <AlertTitle>Lead sources could not be loaded</AlertTitle>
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
      ) : currentData && sources.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl bg-muted/40 p-6">
          <p className="text-sm text-muted-foreground">No lead sources yet.</p>
          <Button onClick={() => formDialog.show({ source: null })}>
            <HugeiconsIcon
              icon={Add01Icon}
              strokeWidth={2}
              data-icon="inline-start"
            />
            Add source
          </Button>
        </div>
      ) : currentData ? (
        <LeadSourceTable
          sources={sources}
          busy={busy}
          reorderDisabled={busy || isFetching}
          onRename={(source) => formDialog.show({ source })}
          onMove={move}
          onReorder={(source, toIndex) =>
            void reorder(source, toIndex, leadSourceHandleId(source.id))
          }
          onToggleActive={(source) => void toggleActive(source)}
          onDelete={(source) => deleteDialog.show(source)}
        />
      ) : null}

      <LeadSourceFormDialog
        open={formDialog.open}
        session={formDialog.session}
        source={formDialog.value?.source ?? null}
        onClose={formDialog.hide}
        onExited={formDialog.clear}
      />
      <DeleteLeadSourceDialog
        open={deleteDialog.open}
        session={deleteDialog.session}
        source={deleteDialog.value}
        onClose={deleteDialog.hide}
        onExited={deleteDialog.clear}
      />
    </div>
  );
}
