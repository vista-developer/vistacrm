"use client";

import { useCallback, useEffect, useRef } from "react";
import { ActivityDialog } from "@/components/activities/ActivityDialog";
import type { ActivityDialogValue } from "@/components/activities/ActivityDialog";
import { DeleteActivityDialog } from "@/components/activities/DeleteActivityDialog";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import type { ActivityType, ReassignEntity, TimelineActivity } from "@/types";

/**
 * The log / edit dialog and the delete confirmation for one record's activity list. Render
 * `dialogs` once, and wire `log`, `edit` and `remove` to the composer and the entries. An entry
 * logged on another record (a contact's call on the company page) is edited against that record.
 * Put `fallbackRef` on an element with `tabIndex={-1}`: it takes focus when the entry's own menu
 * button is gone.
 */
export function useActivityDialogs(record: {
  entity: ReassignEntity;
  id: string;
  name: string;
}) {
  const form = useExitableDialog<ActivityDialogValue>();
  const confirm = useExitableDialog<TimelineActivity>();
  const returnTo = useRef<HTMLElement | null>(null);
  const fallbackRef = useRef<HTMLElement | null>(null);
  const { hide: hideForm, clear: clearForm } = form;
  const { hide: hideConfirm, clear: clearConfirm } = confirm;
  const { show: showForm } = form;
  const { show: showConfirm } = confirm;
  const { entity, id, name } = record;

  // Close both when the page is hidden (kept mounted) or unmounted.
  useEffect(
    () => () => {
      hideForm();
      hideConfirm();
    },
    [hideForm, hideConfirm],
  );

  const giveFocusBack = useCallback(() => {
    const target = returnTo.current;
    returnTo.current = null;
    // Null after "Log …": the dialog itself returns focus to that button.
    if (!target) return;
    requestAnimationFrame(() => {
      (target.isConnected ? target : fallbackRef.current)?.focus();
    });
  }, []);

  const log = useCallback(
    (type: Exclude<ActivityType, "NOTE">) => {
      returnTo.current = null;
      showForm({ entity, recordId: id, recordName: name, type });
    },
    [showForm, entity, id, name],
  );

  const edit = useCallback(
    (activity: TimelineActivity, trigger: HTMLElement | null) => {
      returnTo.current = trigger;
      showForm({
        entity: activity.origin?.entity ?? entity,
        recordId: activity.origin?.id ?? id,
        recordName: activity.origin?.name ?? name,
        type: activity.type,
        activity,
      });
    },
    [showForm, entity, id, name],
  );

  const remove = useCallback(
    (activity: TimelineActivity, trigger: HTMLElement | null) => {
      returnTo.current = trigger;
      showConfirm(activity);
    },
    [showConfirm],
  );

  const dialogs = (
    <>
      <ActivityDialog
        open={form.open}
        session={form.session}
        value={form.value}
        onClose={hideForm}
        onExited={() => {
          clearForm();
          giveFocusBack();
        }}
      />
      <DeleteActivityDialog
        open={confirm.open}
        session={confirm.session}
        activity={confirm.value}
        onClose={hideConfirm}
        onDeleted={() => {
          returnTo.current = fallbackRef.current;
        }}
        onExited={() => {
          clearConfirm();
          giveFocusBack();
        }}
      />
    </>
  );

  return { log, edit, remove, dialogs, fallbackRef };
}
