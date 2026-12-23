"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon } from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ListToolbar } from "@/components/common/ListToolbar";
import { RemoveStageDialog } from "@/components/pipelines/RemoveStageDialog";
import { StageFormDialog } from "@/components/pipelines/StageFormDialog";
import {
  StageTable,
  stageActionsId,
  stageHandleId,
} from "@/components/pipelines/StageTable";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { usePendingOrder } from "@/hooks/usePendingOrder";
import { isApiError } from "@/lib/api-error";
import {
  useGetDefaultPipelineQuery,
  useOrderStagesMutation,
} from "@/store/api/pipelinesApi";
import type { PipelineStage } from "@/types";

function errorMessage(err: unknown): string {
  return isApiError(err) ? err.message : "Something went wrong. Try again.";
}

export function StagesManagement() {
  const { data, currentData, error, isLoading, isError, isFetching, refetch } =
    useGetDefaultPipelineQuery();
  const [orderStages] = useOrderStagesMutation();

  const formDialog = useExitableDialog<{ stage: PipelineStage | null }>();
  const removeDialog = useExitableDialog<PipelineStage>();
  const { hide: hideForm } = formDialog;
  const { hide: hideRemove } = removeDialog;

  // The page can stay mounted but hidden; close any dialog when it is hidden, so it is closed
  // when the page is shown again.
  useEffect(
    () => () => {
      hideForm();
      hideRemove();
    },
    [hideForm, hideRemove],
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

  // Only the movable stages are ordered; the fixed ones stay at the end.
  const movable = useMemo(
    () => currentData?.stages.filter((s) => s.actions.move) ?? [],
    [currentData],
  );
  const fixed = useMemo(
    () => currentData?.stages.filter((s) => !s.actions.move) ?? [],
    [currentData],
  );
  const { items: orderedMovable, begin, settle } = usePendingOrder(movable);
  const stages = useMemo(
    () => [...orderedMovable, ...fixed],
    [orderedMovable, fixed],
  );
  const pipelineId = currentData?.id ?? null;

  /** Move `stage` to `to` (among the movable stages), then give focus back to the control used. */
  async function reorder(stage: PipelineStage, to: number, focusElementId: string) {
    // Not while a fetch is running: it could land after the save and show the old order.
    if (working.current || isFetching || !pipelineId) return;
    const from = orderedMovable.findIndex((s) => s.id === stage.id);
    if (from < 0 || to < 0 || to >= orderedMovable.length || to === from) return;
    working.current = true;
    const ids = orderedMovable.map((s) => s.id);
    ids.splice(to, 0, ...ids.splice(from, 1));
    // Before any await, so it lands in the same render as the end of the drag.
    begin(ids);
    setBusy(true);
    try {
      await orderStages({ pipelineId, ids }).unwrap();
      setAnnouncement(`${stage.name} moved to position ${to + 1}`);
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

  function move(stage: PipelineStage, direction: -1 | 1) {
    const from = orderedMovable.findIndex((s) => s.id === stage.id);
    void reorder(stage, from + direction, stageActionsId(stage.id));
  }

  const notSetUp = isError && isApiError(error) && error.status === 404 && !currentData;

  const addButton =
    currentData && pipelineId ? (
      <Button
        type="button"
        size="sm"
        className="max-md:h-11"
        onClick={() => formDialog.show({ stage: null })}
      >
        <HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />
        Add stage
      </Button>
    ) : null;

  return (
    <div className="flex flex-col gap-4">
      <ListToolbar
        refreshLabel="Refresh deal stages"
        onRefresh={() => void refetch()}
        isRefreshing={isFetching}
        actions={addButton}
      />
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">
          Deals move through these stages from top to bottom.
        </p>
        <p role="status" className="min-h-5 text-sm text-muted-foreground">
          {announcement}
        </p>
      </div>

      {isError && currentData ? (
        <Alert variant="destructive">
          <AlertTitle>Deal stages could not be refreshed</AlertTitle>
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
          aria-label="Loading deal stages"
          className="flex flex-col gap-2"
        >
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      ) : notSetUp ? (
        <div className="flex flex-col items-start gap-3 rounded-xl bg-muted/40 p-6">
          <p className="text-sm text-muted-foreground">
            Deal stages are not set up yet. Run the database seed, then refresh.
          </p>
          <Button
            variant="secondary"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            Refresh
          </Button>
        </div>
      ) : isError && !data ? (
        <div className="flex flex-col gap-3">
          <Alert variant="destructive">
            <AlertTitle>Deal stages could not be loaded</AlertTitle>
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
      ) : currentData ? (
        <StageTable
          stages={stages}
          reorderDisabled={busy || isFetching}
          onEdit={(stage) => formDialog.show({ stage })}
          onMove={move}
          onReorder={(stage, toIndex) =>
            void reorder(stage, toIndex, stageHandleId(stage.id))
          }
          onRemove={(stage) => removeDialog.show(stage)}
        />
      ) : null}

      <StageFormDialog
        open={formDialog.open}
        session={formDialog.session}
        pipelineId={pipelineId}
        stage={formDialog.value?.stage ?? null}
        onClose={formDialog.hide}
        onExited={formDialog.clear}
      />
      <RemoveStageDialog
        open={removeDialog.open}
        session={removeDialog.session}
        pipelineId={pipelineId}
        stage={removeDialog.value}
        onClose={removeDialog.hide}
        onExited={removeDialog.clear}
      />
    </div>
  );
}
