"use client";

import { useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";
import { isApiError } from "@/lib/api-error";
import {
  isLeadClosed,
  LEAD_CLOSED_REASONS,
  LEAD_STATUS_LABEL,
} from "@/lib/leads";
import { useAppDispatch, type RootState } from "@/store";
import { leadsApi, useUpdateLeadMutation } from "@/store/api/leadsApi";
import type {
  LeadDetail,
  LeadStatus,
  LeadUnqualifiedReason,
  UpdateLeadRequest,
} from "@/types";

export type SettableLeadStatus = Exclude<LeadStatus, "CONVERTED">;

/** What is known about the lead when the change starts. Reason and note are needed only for Undo. */
export type StatusSubject = {
  id: string;
  name: string;
  status: LeadStatus;
  updatedAt?: string;
  unqualifiedReason?: LeadUnqualifiedReason | null;
  unqualifiedNote?: string | null;
};

export type StatusChange = {
  status: SettableLeadStatus;
  /** With `UNQUALIFIED` and `JUNK`. */
  reason?: LeadUnqualifiedReason;
  note?: string | null;
};

export type StatusResult =
  | {
      ok: true;
      lead: LeadDetail;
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
  /** Send only if the lead still has this status on the server; otherwise do nothing. */
  expect?: LeadStatus;
  expectedUpdatedAt?: string;
  /** No toast with Undo (used by Undo itself). */
  noUndo?: boolean;
};

/**
 * Told when Undo starts, synchronously before its request. The leads board registers one, so the
 * card goes back at once; the answer says how the request ended. With none (the board is not
 * mounted) Undo just saves.
 */
export type UndoObserver = (
  lead: StatusSubject,
  to: LeadStatus,
) =>
  | { saved: (updatedAt: string, savedAt: number) => void; failed: () => void }
  | undefined;

let undoObserver: UndoObserver | null = null;

/** Register the Undo observer; the returned function removes it (only if it is still the one). */
export function observeLeadUndo(observer: UndoObserver): () => void {
  undoObserver = observer;
  return () => {
    if (undoObserver === observer) undoObserver = null;
  };
}

const STALE_MESSAGE =
  "This lead was changed by someone else, so nothing was changed.";

function toRequest(change: StatusChange): UpdateLeadRequest {
  if (!isLeadClosed(change.status)) return { status: change.status };
  // The status goes along even when it looks unchanged: a colleague may have changed it since.
  return {
    status: change.status,
    unqualifiedReason: change.reason,
    unqualifiedNote: change.note ?? null,
  };
}

/**
 * Changes a lead's status and tells the user, with Undo. Shared by the status path on the detail
 * page, the list's row menu and the "Mark as Attempted to contact" toast.
 *
 * - The saved lead replaces the cached one before this resolves, so the page never shows the old
 *   status again between the save and the refetch.
 * - Undo sends the saved version as a precondition. The server checks it inside the write lock.
 * - A new change dismisses that lead's earlier Undo toast.
 */
export function useChangeLeadStatus() {
  const dispatch = useAppDispatch();
  const [update] = useUpdateLeadMutation();
  // Undo calls back into `change`; the ref always holds the latest one.
  const changeRef = useRef<
    | ((
        subject: StatusSubject,
        next: StatusChange,
        options?: Options,
      ) => Promise<StatusResult>)
    | null
  >(null);

  const change = useCallback(
    async (
      subject: StatusSubject,
      next: StatusChange,
      options: Options = {},
    ): Promise<StatusResult> => {
      const toastId = `lead-status-${subject.id}`;
      try {
        let before = subject;
        if (
          options.expect ||
          (isLeadClosed(subject.status) && !subject.unqualifiedReason)
        ) {
          const latest = await dispatch(
            leadsApi.endpoints.getLead.initiate(subject.id, {
              forceRefetch: true,
              subscribe: false,
            }),
          ).unwrap();
          if (
            latest.status !== (options.expect ?? subject.status) ||
            (subject.updatedAt && subject.updatedAt !== latest.updatedAt)
          ) {
            toast.info(STALE_MESSAGE, { id: toastId });
            // Nothing was sent, so nothing else would refresh the stale row.
            dispatch(
              leadsApi.util.invalidateTags([
                { type: "Lead", id: subject.id },
                { type: "Lead", id: "LIST" },
              ]),
            );
            return { ok: false, error: new Error("stale") };
          }
          before = latest;
        }
        const request = update({
          id: subject.id,
          // If-Match only for Undo and `expect`; an ordinary change merges field by field.
          expectedUpdatedAt:
            options.expectedUpdatedAt ??
            (options.expect ? before.updatedAt : undefined),
          body: toRequest(next),
        });
        const saved = await request.unwrap();
        // The mutation's own fulfilled time. Its invalidation refetch starts after it, so a list
        // request that started at or after this time shows the change. `Date.now()` is the later,
        // safer fallback.
        const savedAt =
          dispatch((_inner, getState) =>
            leadsApi.endpoints.updateLead.select(request.requestId)(
              getState() as RootState,
            ),
          )?.fulfilledTimeStamp ?? Date.now();
        dispatch(
          leadsApi.util.updateQueryData("getLead", subject.id, () => saved),
        );
        // Rows of every cached list show the new status at once; the refetch then confirms it.
        dispatch((inner, getState) => {
          for (const args of leadsApi.util.selectCachedArgsForQuery(
            getState() as RootState,
            "listLeads",
          )) {
            inner(
              leadsApi.util.updateQueryData("listLeads", args, (draft) => {
                const row = draft.items.find((item) => item.id === saved.id);
                if (row) {
                  row.status = saved.status;
                  row.updatedAt = saved.updatedAt;
                  // A status change can start or stop the follow-up plan.
                  row.nextFollowUpAt = saved.nextFollowUpAt;
                }
              }),
            );
          }
        });

        const previous: StatusChange | null =
          before.status === "CONVERTED"
            ? null
            : isLeadClosed(before.status)
              ? // A reason that has since moved to another status can't be chosen again: no Undo.
                before.unqualifiedReason &&
                LEAD_CLOSED_REASONS[before.status].includes(
                  before.unqualifiedReason,
                )
                ? {
                    status: before.status,
                    reason: before.unqualifiedReason,
                    note: before.unqualifiedNote ?? null,
                  }
                : null
              : { status: before.status };
        const unchanged = subject.status === next.status;
        if (options.noUndo) {
          toast.success(
            `${subject.name} is now ${LEAD_STATUS_LABEL[saved.status].toLowerCase()}`,
            {
              id: toastId,
            },
          );
        } else if (unchanged) {
          toast.success("Reason updated", { id: toastId });
        } else {
          toast.success(
            `${subject.name} marked ${LEAD_STATUS_LABEL[saved.status].toLowerCase()}`,
            {
              id: toastId,
              duration: 8000,
              action: previous
                ? {
                    label: "Undo",
                    onClick: () => {
                      const handle = undoObserver?.(saved, previous.status);
                      void changeRef.current
                        ?.(saved, previous, {
                          expectedUpdatedAt: saved.updatedAt,
                          noUndo: true,
                        })
                        .then((result) => {
                          if (result.ok)
                            handle?.saved(result.lead.updatedAt, result.savedAt);
                          else handle?.failed();
                        });
                    },
                  }
                : undefined,
            },
          );
        }
        return { ok: true, lead: saved, savedAt };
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
    changeRef.current = change;
  }, [change]);

  return change;
}
