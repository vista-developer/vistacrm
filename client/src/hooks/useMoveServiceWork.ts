"use client";

import { useCallback } from "react";
import { toast } from "sonner";
import { isApiError } from "@/lib/api-error";
import { SERVICE_CYCLE_STATUS_LABEL } from "@/lib/service-work";
import { useAppDispatch, type RootState } from "@/store";
import {
  clientServicesApi,
  useMoveServiceCycleMutation,
} from "@/store/api/clientServicesApi";
import type {
  MoveServiceCycleRequest,
  ServiceWorkCard,
  ServiceWorkDetail,
} from "@/types";

/** What is known about the work when the move starts. */
export type ServiceWorkSubject = Pick<
  ServiceWorkCard,
  "id" | "status" | "updatedAt" | "service"
>;

export type ServiceMoveResult =
  | {
      ok: true;
      work: ServiceWorkDetail;
      /**
       * When the server answered the save (the mutation's own timestamp). A list request that
       * started at or after it shows the change; one that started before may not.
       */
      savedAt: number;
    }
  | { ok: false; error: unknown };

/**
 * Moves one piece of work to another status and tells the user. Shared by the board (drop and card
 * menu), the list, and the status select and Done and Skip buttons in the side sheet.
 *
 * - The saved work replaces the cached one before this resolves, so nothing shows the old status
 *   between the save and the refetch.
 * - The write carries the version the screen showed (`If-Match`). A 412 comes back as an error.
 * - `quiet`: no toast on failure; the caller shows the error next to its fields (a dialog).
 * - `onAsk`: when the move lands in Waiting for documents and the person may ask the client, the
 *   success toast gains an "Ask the client" button that calls it. Nothing is sent by the move.
 */
export function useMoveServiceWork() {
  const dispatch = useAppDispatch();
  const [update] = useMoveServiceCycleMutation();

  return useCallback(
    async (
      subject: ServiceWorkSubject,
      body: MoveServiceCycleRequest,
      options: {
        quiet?: boolean;
        /** Called from the toast's "Ask the client" button after a move into Waiting for documents. */
        onAsk?: (work: ServiceWorkDetail) => void;
      } = {},
    ): Promise<ServiceMoveResult> => {
      const toastId = `service-work-${subject.id}`;
      try {
        const request = update({
          id: subject.id,
          version: subject.updatedAt,
          body,
        });
        const saved = await request.unwrap();
        const savedAt =
          dispatch((_inner, getState) =>
            clientServicesApi.endpoints.moveServiceCycle.select(
              request.requestId,
            )(getState() as RootState),
          )?.fulfilledTimeStamp ?? Date.now();
        dispatch(
          clientServicesApi.util.updateQueryData(
            "getServiceCycle",
            subject.id,
            () => saved,
          ),
        );
        const apply = (row: ServiceWorkCard) => {
          if (row.id !== saved.id) return;
          row.status = saved.status;
          row.updatedAt = saved.updatedAt;
          row.referenceNumber = saved.referenceNumber;
          row.actions = saved.actions;
        };
        dispatch((inner, getState) => {
          const state = getState() as RootState;
          for (const args of clientServicesApi.util.selectCachedArgsForQuery(
            state,
            "listServiceCycles",
          )) {
            inner(
              clientServicesApi.util.updateQueryData(
                "listServiceCycles",
                args,
                (draft) => {
                  draft.items.forEach(apply);
                },
              ),
            );
          }
        });
        const message = `${subject.service.name} is now ${SERVICE_CYCLE_STATUS_LABEL[saved.status].toLowerCase()}`;
        // Moving to Waiting for documents sends nothing; offer to ask the client, once, if possible.
        if (
          options.onAsk &&
          saved.status === "WAITING_DOCUMENTS" &&
          subject.status !== "WAITING_DOCUMENTS" &&
          saved.actions.ask &&
          !saved.documentRequest
        ) {
          const onAsk = options.onAsk;
          toast.success(message, {
            id: toastId,
            duration: 10000,
            action: {
              label: "Ask the client",
              onClick: () => onAsk(saved),
            },
            classNames: { actionButton: "max-md:h-11!" },
          });
        } else {
          toast.success(message, { id: toastId });
        }
        return { ok: true, work: saved, savedAt };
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
}
