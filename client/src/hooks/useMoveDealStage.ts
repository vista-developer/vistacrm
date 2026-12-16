"use client";

import { useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";
import { isApiError } from "@/lib/api-error";
import { useAppDispatch, type RootState } from "@/store";
import { dealsApi, useMoveDealStageMutation } from "@/store/api/dealsApi";
import type {
  DealDetail,
  DealLostReason,
  MoveDealStageRequest,
  StageRef,
} from "@/types";

/** What is known about the deal when the move starts. Reason and note are needed only for Undo. */
export type DealSubject = {
  id: string;
  title: string;
  stage: StageRef;
  updatedAt?: string;
  lostReason?: DealLostReason | null;
  lostNote?: string | null;
};

export type StageChange = {
  stageId: string;
  /** With a Lost stage. */
  reason?: DealLostReason;
  note?: string | null;
};

export type StageMoveResult =
  | {
      ok: true;
      deal: DealDetail;
      /**
       * When the server answered the save (the mutation's own timestamp). A list request that
       * started at or after it shows the change; one that started before may not.
       */
      savedAt: number;
    }
  | { ok: false; error: unknown };

type Options = {
  /** Show nothing on failure; the caller shows the error (a dialog next to its fields). */
  quiet?: boolean;
  expectedUpdatedAt?: string;
  /** No toast with Undo (used by Undo itself). */
  noUndo?: boolean;
};

/**
 * Told when Undo starts, synchronously before its request. The deals board registers one while it
 * is mounted, so the card goes back at once; the answer says how the request ended. With none,
 * Undo just saves.
 */
export type DealUndoObserver = (
  deal: DealSubject,
  toStageId: string,
) =>
  | { saved: (updatedAt: string, savedAt: number) => void; failed: () => void }
  | undefined;

let undoObserver: DealUndoObserver | null = null;

/** Register the Undo observer; the returned function removes it (only if it is still the one). */
export function observeDealUndo(observer: DealUndoObserver): () => void {
  undoObserver = observer;
  return () => {
    if (undoObserver === observer) undoObserver = null;
  };
}

function toBody(change: StageChange, to: StageRef): MoveDealStageRequest {
  if (to.type !== "LOST") return { stageId: change.stageId };
  return {
    stageId: change.stageId,
    lostReason: change.reason,
    lostNote: change.note ?? null,
  };
}

/**
 * Moves a deal to another stage and tells the user, with Undo. Shared by the board, the list's
 * row menu and the stage path on the deal page.
 *
 * - The saved deal replaces the cached one before this resolves, so nothing shows the old stage
 *   between the save and the refetch.
 * - Undo sends the saved version as a precondition (`If-Match`). The server checks it inside the
 *   write lock, so it never overwrites someone else's change.
 * - A new move dismisses that deal's earlier Undo toast.
 */
export function useMoveDealStage() {
  const dispatch = useAppDispatch();
  const [update] = useMoveDealStageMutation();
  // Undo calls back into `move`; the ref always holds the latest one.
  const moveRef = useRef<
    | ((
        subject: DealSubject,
        next: StageChange,
        to: StageRef,
        options?: Options,
      ) => Promise<StageMoveResult>)
    | null
  >(null);

  const move = useCallback(
    async (
      subject: DealSubject,
      next: StageChange,
      to: StageRef,
      options: Options = {},
    ): Promise<StageMoveResult> => {
      const toastId = `deal-stage-${subject.id}`;
      try {
        const request = update({
          id: subject.id,
          expectedUpdatedAt: options.expectedUpdatedAt,
          body: toBody(next, to),
        });
        const saved = await request.unwrap();
        // The mutation's own fulfilled time. Its invalidation refetch starts after it, so a list
        // request that started at or after this time shows the change. `Date.now()` is the later,
        // safer fallback.
        const savedAt =
          dispatch((_inner, getState) =>
            dealsApi.endpoints.moveDealStage.select(request.requestId)(
              getState() as RootState,
            ),
          )?.fulfilledTimeStamp ?? Date.now();
        dispatch(dealsApi.util.updateQueryData("getDeal", subject.id, () => saved));
        // Rows of every cached list show the new stage at once; the refetch then confirms it.
        const apply = (row: {
          id: string;
          stage: StageRef;
          updatedAt: string;
          closedAt: string | null;
          lostReason: DealLostReason | null;
          lostNote: string | null;
          actions: DealDetail["actions"];
        }) => {
          if (row.id !== saved.id) return;
          row.stage = saved.stage;
          row.updatedAt = saved.updatedAt;
          row.closedAt = saved.closedAt;
          row.lostReason = saved.lostReason;
          row.lostNote = saved.lostNote;
          row.actions = saved.actions;
        };
        dispatch((inner, getState) => {
          const state = getState() as RootState;
          for (const args of dealsApi.util.selectCachedArgsForQuery(
            state,
            "listDeals",
          )) {
            inner(
              dealsApi.util.updateQueryData("listDeals", args, (draft) => {
                draft.items.forEach(apply);
              }),
            );
          }
          for (const args of dealsApi.util.selectCachedArgsForQuery(
            state,
            "getDealBoard",
          )) {
            inner(
              dealsApi.util.updateQueryData("getDealBoard", args, (draft) => {
                draft.columns.forEach((column) => column.items.forEach(apply));
              }),
            );
          }
        });

        const previous: StageChange | null =
          subject.stage.type === "WON"
            ? null
            : subject.stage.type === "LOST"
              ? subject.lostReason
                ? {
                    stageId: subject.stage.id,
                    reason: subject.lostReason,
                    note: subject.lostNote ?? null,
                  }
                : null
              : { stageId: subject.stage.id };
        const unchanged = subject.stage.id === saved.stage.id;
        if (options.noUndo) {
          toast.success(`${subject.title} moved back to ${saved.stage.name}`, {
            id: toastId,
          });
        } else if (unchanged) {
          toast.success("Reason updated", { id: toastId });
        } else {
          toast.success(
            saved.stage.type === "LOST"
              ? `${subject.title} marked lost`
              : `${subject.title} moved to ${saved.stage.name}`,
            {
              id: toastId,
              duration: 8000,
              action: previous
                ? {
                    label: "Undo",
                    onClick: () => {
                      const handle = undoObserver?.(
                        { ...saved, title: subject.title },
                        previous.stageId,
                      );
                      void moveRef.current
                        ?.({ ...saved }, previous, subject.stage, {
                          expectedUpdatedAt: saved.updatedAt,
                          noUndo: true,
                        })
                        .then((result) => {
                          if (result.ok)
                            handle?.saved(result.deal.updatedAt, result.savedAt);
                          else handle?.failed();
                        });
                    },
                  }
                : undefined,
            },
          );
        }
        return { ok: true, deal: saved, savedAt };
      } catch (error) {
        if (!options.quiet) {
          toast.error(
            isApiError(error)
              ? error.message
              : "Something went wrong. Try again.",
            { id: toastId },
          );
        }
        return { ok: false, error };
      }
    },
    [dispatch, update],
  );

  useEffect(() => {
    moveRef.current = move;
  }, [move]);

  return move;
}
