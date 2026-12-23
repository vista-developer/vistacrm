"use client";

import { useId, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { ClientServiceAssigneeSelect } from "@/components/services/ClientServiceAssigneeSelect";
import {
  DialogFailure,
  FieldMessage,
  ServiceDialogShell,
  useDialogSubmit,
} from "@/components/services/ServiceDialog";
import { workClientName, workTitle } from "@/components/services/service-work-text";
import {
  useAssignClientServiceMutation,
  useAssignServiceCycleMutation,
} from "@/store/api/clientServicesApi";
import type {
  AssigneeOption,
  ClientServiceItem,
  ServiceWorkCard,
} from "@/types";

/** What is being handed to someone else: one piece of work, or a whole client service. */
export type ReassignTarget =
  | { kind: "work"; work: ServiceWorkCard }
  | { kind: "service"; service: ClientServiceItem };

function Form({
  target,
  setBusy,
  onClose,
}: {
  target: ReassignTarget;
  setBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const uid = useId();
  const [assignWork] = useAssignServiceCycleMutation();
  const [assignService] = useAssignClientServiceMutation();
  const submit = useDialogSubmit(setBusy);
  const [person, setPerson] = useState<AssigneeOption | null>(null);
  const [moveOpenWork, setMoveOpenWork] = useState(true);
  const [error, setError] = useState("");

  const current =
    target.kind === "work" ? target.work.assignee : target.service.assignee;
  const openWork = target.kind === "service" ? target.service.openWork : 0;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (submit.pending) return;
    if (!person) {
      setError("Choose who does it");
      return;
    }
    setError("");
    const ok = await submit.run(() =>
      target.kind === "work"
        ? assignWork({
            id: target.work.id,
            version: target.work.updatedAt,
            assigneeId: person.id,
          }).unwrap()
        : assignService({
            id: target.service.id,
            version: target.service.updatedAt,
            body: { assigneeId: person.id, moveOpenWork },
          }).unwrap(),
    );
    if (ok) {
      toast.success(`Now done by ${person.name}`);
      onClose();
    }
  }

  const message = error || submit.fieldErrors.assigneeId;
  const heading =
    target.kind === "work"
      ? `${workTitle(target.work)} for ${workClientName(target.work)}.`
      : `${target.service.service.name} for ${target.service.client.name ?? "a client you can't see"}.`;
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {target.kind === "work" ? "Give this work to someone" : "Change who does it"}
        </DialogTitle>
        <DialogDescription>
          {heading}{" "}
          {current ? `Now done by ${current.name}.` : "No one does it yet."}
        </DialogDescription>
      </DialogHeader>
      <form className="grid gap-4" noValidate onSubmit={(e) => void onSubmit(e)}>
        <Field className="gap-1.5">
          <FieldLabel htmlFor={`${uid}-person`}>Who does it</FieldLabel>
          <ClientServiceAssigneeSelect
            id={`${uid}-person`}
            excludeId={current?.id}
            value={person}
            disabled={submit.pending}
            invalid={Boolean(message)}
            describedBy={message ? `${uid}-person-error` : undefined}
            onChange={(next) => {
              setPerson(next);
              setError("");
              submit.clearField("assigneeId");
            }}
          />
          <FieldMessage id={`${uid}-person-error`} text={message} />
        </Field>
        {target.kind === "service" && openWork > 0 ? (
          <div className="flex items-start gap-3">
            <Checkbox
              id={`${uid}-move`}
              checked={moveOpenWork}
              disabled={submit.pending}
              onCheckedChange={(checked) => setMoveOpenWork(checked === true)}
            />
            <label htmlFor={`${uid}-move`} className="grid gap-0.5 text-sm">
              <span>
                Also move {openWork} open {openWork === 1 ? "item" : "items"}
              </span>
              <span className="text-xs text-muted-foreground">
                Untick to leave open work with the person who has it now.
              </span>
            </label>
          </div>
        ) : null}
        {target.kind === "work" ? (
          <p className="text-xs text-muted-foreground">
            Only this piece of work moves. Later work stays with whoever does
            the service.
          </p>
        ) : null}
        <DialogFailure failure={submit.failure} onReload={onClose} />
        <DialogFooter className="max-md:[&_button]:h-11">
          <Button
            type="button"
            variant="outline"
            disabled={submit.pending}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={submit.pending || !person}>
            {submit.pending ? "Saving…" : "Reassign"}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

/** Hand one piece of work, or a whole service, to someone else who can do client service work. */
export function ReassignWorkDialog({
  open,
  session,
  target,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  target: ReassignTarget | null;
  onClose: () => void;
  onExited: () => void;
}) {
  return (
    <ServiceDialogShell open={open} onClose={onClose} onExited={onExited}>
      {(setBusy) =>
        target ? (
          <Form
            key={session}
            target={target}
            setBusy={setBusy}
            onClose={onClose}
          />
        ) : null
      }
    </ServiceDialogShell>
  );
}
