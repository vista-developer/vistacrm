"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { SquareLock02Icon } from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { ScrollDialogContent } from "@/components/common/ScrollDialogContent";
import {
  FollowUpFields,
  followUpFieldId,
} from "@/components/follow-ups/FollowUpFields";
import { FollowUpAssigneeSelect } from "@/components/follow-ups/FollowUpAssigneeSelect";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { usePermission } from "@/hooks/usePermission";
import { ENTITY_LABEL } from "@/lib/activities";
import { isApiError } from "@/lib/api-error";
import { addDays } from "@/lib/company-time";
import {
  checkFollowUpFields,
  dueParts,
  placeFieldErrors,
  type FollowUpFieldErrors,
  type FollowUpFieldKey,
  type FollowUpFieldValues,
} from "@/lib/follow-ups";
import { useGetMeQuery } from "@/store/api/authApi";
import {
  useCreateFollowUpMutation,
  useUpdateFollowUpMutation,
} from "@/store/api/followUpsApi";
import type {
  AssigneeOption,
  FollowUpItem,
  ReassignEntity,
  UpdateFollowUpRequest,
} from "@/types";

/** What the dialog is for: a new follow-up on a record, or an existing one to change. */
export type FollowUpDialogValue =
  | {
      mode: "add";
      entity: ReassignEntity;
      recordId: string;
      recordName: string;
    }
  | { mode: "edit"; item: FollowUpItem };

const FIELD_ORDER: FollowUpFieldKey[] = ["title", "date", "time"];

function FollowUpForm({
  value,
  onClose,
  onBusyChange,
}: {
  value: FollowUpDialogValue;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const uid = useId();
  const today = useCompanyToday();
  const timeZone = useCompanyTimeZone();
  const { data: me } = useGetMeQuery();
  const canAssignPermission = usePermission("TASKS", "assign");
  const [create] = useCreateFollowUpMutation();
  const [update] = useUpdateFollowUpMutation();
  const item = value.mode === "edit" ? value.item : null;
  const entity = item?.record?.entity ?? (value.mode === "add" ? value.entity : null);
  const recordId = item?.record?.id ?? (value.mode === "add" ? value.recordId : null);
  const recordName = item?.record?.name ?? (value.mode === "add" ? value.recordName : null);
  // A step of the automatic plan always belongs to the lead's owner.
  const canAssign =
    entity !== null &&
    recordId !== null &&
    (item ? item.actions.assign && !item.plan : canAssignPermission);

  const [start] = useState(() =>
    item
      ? dueParts(item, timeZone)
      : { date: addDays(today, 1), time: "" },
  );
  const [values, setValues] = useState<FollowUpFieldValues>({
    type: item?.type ?? "CALL",
    title: item?.title ?? "",
    date: start.date,
    time: start.time,
  });
  const self: AssigneeOption | null = me
    ? { id: me.user.id, name: me.user.name, roleName: me.role.name, invited: false }
    : null;
  const startAssignee: AssigneeOption | null = item
    ? { id: item.assignee.id, name: item.assignee.name, roleName: "", invited: false }
    : self;
  const [assignee, setAssignee] = useState<AssigneeOption | null>(startAssignee);
  const [errors, setErrors] = useState<FollowUpFieldErrors>({});
  const [assigneeError, setAssigneeError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);

  function change(patch: Partial<FollowUpFieldValues>) {
    setValues((prev) => ({ ...prev, ...patch }));
    setErrors((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(patch) as (keyof FollowUpFieldValues)[]) {
        if (key === "type") delete next.title;
        else delete next[key];
      }
      // A new date makes an old "time has passed" message stale, and the reverse.
      if ("date" in patch) delete next.time;
      return next;
    });
  }

  function focusFirst(found: FollowUpFieldErrors) {
    const first = FIELD_ORDER.find((key) => found[key]);
    if (first) {
      requestAnimationFrame(() =>
        document.getElementById(followUpFieldId(uid, first))?.focus(),
      );
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    setFormError(null);
    setAssigneeError(null);
    const whenChanged = !item || values.date !== start.date || values.time !== start.time;
    const found = checkFollowUpFields(values, timeZone, { checkPast: whenChanged });
    if (Object.keys(found).length > 0) {
      setErrors(found);
      focusFirst(found);
      return;
    }
    setErrors({});
    const title = values.title.trim();
    const assigneeChanged =
      canAssign && assignee !== null && assignee.id !== startAssignee?.id;
    submitting.current = true;
    setPending(true);
    onBusyChange(true);
    try {
      if (item) {
        const changes: UpdateFollowUpRequest = { id: item.id };
        if (values.type !== item.type) changes.type = values.type;
        if (title !== (item.title ?? "")) changes.title = title || null;
        if (whenChanged) {
          changes.date = values.date;
          changes.time = values.time || null;
        }
        if (assigneeChanged) changes.assigneeId = assignee.id;
        // Nothing changed: there is nothing to save.
        if (Object.keys(changes).length > 1) await update(changes).unwrap();
        toast.success("Follow-up saved");
      } else if (value.mode === "add") {
        await create({
          entity: value.entity,
          recordId: value.recordId,
          type: values.type,
          ...(title ? { title } : {}),
          date: values.date,
          ...(values.time ? { time: values.time } : {}),
          ...(assigneeChanged ? { assigneeId: assignee.id } : {}),
        }).unwrap();
        toast.success("Follow-up added");
      }
      onClose();
    } catch (failure) {
      if (!isApiError(failure)) {
        setFormError("Could not save. Try again.");
        return;
      }
      const placed = placeFieldErrors(failure.fieldErrors);
      const assigneeMessage = failure.fieldErrors?.assigneeId?.[0] ?? null;
      setErrors(placed);
      setAssigneeError(assigneeMessage);
      focusFirst(placed);
      setFormError(
        Object.keys(placed).length > 0 || assigneeMessage
          ? null
          : failure.message,
      );
    } finally {
      submitting.current = false;
      setPending(false);
      onBusyChange(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      {recordName && entity ? (
        <div className="grid min-w-0 content-start gap-1.5">
          <Label htmlFor={`${uid}-record`}>{ENTITY_LABEL[entity]}</Label>
          <InputGroup className="border-transparent bg-muted">
            <InputGroupInput
              id={`${uid}-record`}
              readOnly
              value={recordName}
              title={recordName}
              className="text-ellipsis"
            />
            <InputGroupAddon align="inline-end">
              <HugeiconsIcon
                icon={SquareLock02Icon}
                strokeWidth={2}
                aria-hidden="true"
                className="size-3.5"
              />
            </InputGroupAddon>
          </InputGroup>
        </div>
      ) : null}
      <FollowUpFields
        uid={uid}
        values={values}
        errors={errors}
        disabled={pending}
        marksFirstField
        onChange={change}
      />
      {canAssign && entity && recordId ? (
        <div className="grid min-w-0 content-start gap-1.5">
          <Label htmlFor={`${uid}-assignee`}>Assigned to</Label>
          <FollowUpAssigneeSelect
            id={`${uid}-assignee`}
            entity={entity}
            recordId={recordId}
            value={assignee}
            disabled={pending}
            invalid={Boolean(assigneeError)}
            describedBy={assigneeError ? `${uid}-assignee-error` : undefined}
            onChange={(next) => {
              setAssignee(next ?? startAssignee);
              setAssigneeError(null);
            }}
          />
          {assigneeError ? (
            <p
              id={`${uid}-assignee-error`}
              role="alert"
              className="text-sm text-destructive"
            >
              {assigneeError}
            </p>
          ) : null}
        </div>
      ) : null}
      {item?.plan ? (
        <p className="text-sm text-muted-foreground">
          Later steps move if needed.
        </p>
      ) : null}
      <div aria-live="polite">
        {formError ? (
          <Alert variant="destructive">
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        ) : null}
      </div>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Add a follow-up to a record, or edit one. Stays mounted and is driven by `open`; keep `value`
 * set until `onExited`. The form is keyed by `session`, so each opening starts fresh.
 */
export function FollowUpDialog({
  open,
  session,
  value,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  value: FollowUpDialogValue | null;
  onClose: () => void;
  onExited: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onExited();
      }}
    >
      <ScrollDialogContent
        showCloseButton={!busy}
        // The record is locked, so start at the first thing to fill in.
        initialFocus={() =>
          document.querySelector<HTMLElement>("[data-first-field]")
        }
      >
        <DialogHeader>
          <DialogTitle>
            {value?.mode === "edit" ? "Edit follow-up" : "Add follow-up"}
          </DialogTitle>
          <DialogDescription>
            Plan what to do next and when. Nothing is sent to anyone.
          </DialogDescription>
        </DialogHeader>
        {value ? (
          <FollowUpForm
            key={session}
            value={value}
            onClose={onClose}
            onBusyChange={setBusy}
          />
        ) : null}
      </ScrollDialogContent>
    </Dialog>
  );
}
