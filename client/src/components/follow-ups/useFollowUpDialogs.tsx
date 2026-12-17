"use client";

import { useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";
import { DeleteFollowUpDialog } from "@/components/follow-ups/DeleteFollowUpDialog";
import { FinishFollowUpDialog } from "@/components/follow-ups/FinishFollowUpDialog";
import {
  FollowUpDialog,
  type FollowUpDialogValue,
} from "@/components/follow-ups/FollowUpDialog";
import { StopPlanDialog } from "@/components/follow-ups/StopPlanDialog";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { isApiError } from "@/lib/api-error";
import {
  useCompleteFollowUpMutation,
  useSetFollowUpStatusMutation,
} from "@/store/api/followUpsApi";
import type { FollowUpItem, ReassignEntity } from "@/types";

const GENERIC_ERROR = "Something went wrong. Try again.";

/** True for an "Other" that a person added: it is closed with one click, without the dialog. */
export function finishesAtOnce(item: FollowUpItem): boolean {
  return item.type === "OTHER" && item.plan === null;
}

/**
 * The dialogs of follow-ups for one list or card, and the quick actions that need no dialog
 * (finishing an added "Other", cancelling, reopening). Render `dialogs` once and wire the
 * handlers to the rows.
 *
 * Focus: when a dialog closes it returns to the control that opened it, or to `fallbackRef` when
 * that control has gone (a deleted or moved row). Put `fallbackRef` on an element with
 * `tabIndex={-1}`. A write that ends with focus lost does the same.
 *
 * Every handler ignores a second call for the same follow-up while the first is running, so a
 * double click never sends twice.
 */
export function useFollowUpDialogs() {
  const form = useExitableDialog<FollowUpDialogValue>();
  const finishDialog = useExitableDialog<FollowUpItem>();
  const confirmDelete = useExitableDialog<FollowUpItem>();
  const stopDialog = useExitableDialog<{ leadId: string; left: number }>();
  const [complete] = useCompleteFollowUpMutation();
  const [setStatus] = useSetFollowUpStatusMutation();
  const returnTo = useRef<HTMLElement | null>(null);
  const fallbackRef = useRef<HTMLElement | null>(null);
  const running = useRef(new Set<string>());
  const { hide: hideForm, show: showForm, clear: clearForm } = form;
  const { hide: hideFinish, show: showFinish, clear: clearFinish } =
    finishDialog;
  const { hide: hideDelete, show: showDelete, clear: clearDelete } =
    confirmDelete;
  const { hide: hideStop, show: showStop, clear: clearStop } = stopDialog;

  // Close all of them when the page is hidden (kept mounted) or unmounted.
  useEffect(
    () => () => {
      hideForm();
      hideFinish();
      hideDelete();
      hideStop();
    },
    [hideForm, hideFinish, hideDelete, hideStop],
  );

  const giveFocusBack = useCallback(() => {
    const target = returnTo.current;
    returnTo.current = null;
    // Null for a button that opened the dialog itself: the dialog returns focus to it.
    if (!target) return;
    requestAnimationFrame(() => {
      (target.isConnected ? target : fallbackRef.current)?.focus();
    });
  }, []);

  /** After a write that may have removed the row the person acted on. */
  const settleFocus = useCallback(() => {
    const attempt = () => {
      const active = document.activeElement;
      if (active && active !== document.body && active.isConnected) return;
      fallbackRef.current?.focus();
    };
    requestAnimationFrame(() => requestAnimationFrame(attempt));
    window.setTimeout(attempt, 350);
  }, []);

  const guarded = useCallback(
    async (id: string, run: () => Promise<void>) => {
      if (running.current.has(id)) return;
      running.current.add(id);
      try {
        await run();
      } finally {
        running.current.delete(id);
      }
    },
    [],
  );

  const add = useCallback(
    (
      record: { entity: ReassignEntity; id: string; name: string },
      /** A menu item that opened it: the menu is gone, so focus goes back to its button. */
      trigger: HTMLElement | null = null,
    ) => {
      returnTo.current = trigger;
      showForm({
        mode: "add",
        entity: record.entity,
        recordId: record.id,
        recordName: record.name,
      });
    },
    [showForm],
  );

  const edit = useCallback(
    (item: FollowUpItem, trigger: HTMLElement | null) => {
      returnTo.current = trigger;
      showForm({ mode: "edit", item });
    },
    [showForm],
  );

  const reopen = useCallback(
    (item: FollowUpItem) =>
      guarded(item.id, async () => {
        try {
          await setStatus({ id: item.id, status: "OPEN" }).unwrap();
          toast.success("Follow-up reopened");
        } catch (failure) {
          toast.error(isApiError(failure) ? failure.message : GENERIC_ERROR);
        }
        settleFocus();
      }),
    [guarded, setStatus, settleFocus],
  );

  const cancel = useCallback(
    (item: FollowUpItem) =>
      guarded(item.id, async () => {
        try {
          await setStatus({ id: item.id, status: "CANCELLED" }).unwrap();
          // A step of the plan cannot be reopened, so only the ones people added get Undo.
          toast.success("Follow-up cancelled", {
            id: `follow-up-${item.id}`,
            duration: 8000,
            action: item.plan
              ? undefined
              : { label: "Undo", onClick: () => void reopen(item) },
          });
        } catch (failure) {
          toast.error(isApiError(failure) ? failure.message : GENERIC_ERROR);
        }
        settleFocus();
      }),
    [guarded, setStatus, reopen, settleFocus],
  );

  const quickFinish = useCallback(
    (item: FollowUpItem) =>
      guarded(item.id, async () => {
        try {
          await complete({ id: item.id }).unwrap();
          toast.success("Done", {
            id: `follow-up-${item.id}`,
            duration: 8000,
            action: { label: "Undo", onClick: () => void reopen(item) },
          });
        } catch (failure) {
          toast.error(isApiError(failure) ? failure.message : GENERIC_ERROR);
        }
        settleFocus();
      }),
    [guarded, complete, reopen, settleFocus],
  );

  /** The tick: an added "Other" closes at once; everything else opens the finish dialog. */
  const finish = useCallback(
    (item: FollowUpItem, trigger: HTMLElement | null) => {
      if (finishesAtOnce(item)) {
        void quickFinish(item);
        return;
      }
      returnTo.current = trigger;
      showFinish(item);
    },
    [quickFinish, showFinish],
  );

  const remove = useCallback(
    (item: FollowUpItem, trigger: HTMLElement | null) => {
      returnTo.current = trigger;
      showDelete(item);
    },
    [showDelete],
  );

  const stopPlan = useCallback(
    (leadId: string, left: number, trigger: HTMLElement | null) => {
      returnTo.current = trigger;
      showStop({ leadId, left });
    },
    [showStop],
  );

  const dialogs = (
    <>
      <FollowUpDialog
        open={form.open}
        session={form.session}
        value={form.value}
        onClose={hideForm}
        onExited={() => {
          clearForm();
          giveFocusBack();
        }}
      />
      <FinishFollowUpDialog
        open={finishDialog.open}
        session={finishDialog.session}
        item={finishDialog.value}
        onClose={hideFinish}
        onDone={() => {
          returnTo.current = fallbackRef.current;
        }}
        onExited={() => {
          clearFinish();
          giveFocusBack();
        }}
      />
      <DeleteFollowUpDialog
        open={confirmDelete.open}
        session={confirmDelete.session}
        item={confirmDelete.value}
        onClose={hideDelete}
        onDeleted={() => {
          returnTo.current = fallbackRef.current;
        }}
        onExited={() => {
          clearDelete();
          giveFocusBack();
        }}
      />
      <StopPlanDialog
        open={stopDialog.open}
        session={stopDialog.session}
        target={stopDialog.value}
        onClose={hideStop}
        onExited={() => {
          clearStop();
          giveFocusBack();
        }}
      />
    </>
  );

  return { add, edit, finish, cancel, reopen, remove, stopPlan, dialogs, fallbackRef };
}

export type FollowUpHandlers = Pick<
  ReturnType<typeof useFollowUpDialogs>,
  "edit" | "finish" | "cancel" | "reopen" | "remove"
>;
