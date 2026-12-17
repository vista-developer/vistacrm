"use client";

import { useId, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { OwnerSelect } from "@/components/common/OwnerSelect";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { usePermission } from "@/hooks/usePermission";
import type { useExitableDialog } from "@/hooks/useExitableDialog";
import { isApiError } from "@/lib/api-error";
import {
  countOf,
  reassignMessage,
  type ReassignSnapshot,
} from "@/lib/ownership";
import { useReassignRecordsMutation } from "@/store/api/ownershipApi";
import type { AssigneeOption, ReassignEntity } from "@/types";

export function ReassignDialog({
  dialog,
  onMoved,
}: {
  dialog: ReturnType<typeof useExitableDialog<ReassignSnapshot>>;
  onMoved?: () => void;
}) {
  if (!dialog.value) return null;
  return (
    <ReassignForm
      key={dialog.session}
      open={dialog.open}
      snapshot={dialog.value}
      onClose={dialog.hide}
      onExited={dialog.clear}
      onMoved={onMoved}
    />
  );
}

function ReassignForm({
  open,
  snapshot,
  onClose,
  onExited,
  onMoved,
}: {
  open: boolean;
  snapshot: ReassignSnapshot;
  onClose: () => void;
  onExited: () => void;
  onMoved?: () => void;
}) {
  const id = useId();
  const { entity, records } = snapshot;
  const canAssignContacts = usePermission("CONTACTS", "assign");
  const offerContacts = entity === "ACCOUNTS" && canAssignContacts;
  const [includeContacts, setIncludeContacts] = useState(true);
  const withContacts = offerContacts && includeContacts;
  const modules: ReassignEntity[] = withContacts
    ? [entity, "CONTACTS"]
    : [entity];
  const [owner, setOwner] = useState<AssigneeOption | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [move, { isLoading }] = useReassignRecordsMutation();
  const owners = new Set(records.map((row) => row.ownerId));
  const commonOwner = owners.size === 1 ? records[0] : undefined;
  const single = records.length === 1;
  const count = countOf(entity, records.length);

  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (!owner || isLoading) return;
    setError(null);
    setFieldError(null);
    try {
      const result = await move({
        entity,
        newOwnerId: owner.id,
        withContacts,
        records: records.map(({ id, ownerId }) => ({ id, ownerId })),
      }).unwrap();
      const message = reassignMessage(snapshot, result, owner.name);
      if (message.partial) toast.warning(message.text);
      else toast.success(message.text);
      onMoved?.();
      onClose();
    } catch (failure) {
      const apiError = isApiError(failure) ? failure : null;
      const invalid =
        apiError?.status === 400
          ? apiError.fieldErrors?.newOwnerId?.join(" ")
          : null;
      if (invalid) setFieldError(invalid);
      else
        setError(apiError?.message ?? "Could not reassign the selected records. Try again.");
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !isLoading) onClose();
      }}
      onOpenChangeComplete={(next) => {
        if (!next) onExited();
      }}
    >
      <DialogContent showCloseButton={!isLoading}>
        <DialogHeader>
          <DialogTitle>
            Reassign {single ? records[0].name : count}
          </DialogTitle>
          <DialogDescription>
            Currently assigned to {commonOwner?.ownerName ?? `${owners.size} people`}.
            People who only see their own records will lose access to these.
          </DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={confirm}>
          <div className="grid gap-2">
            <Label htmlFor={id}>Assign to</Label>
            <OwnerSelect
              key={modules.join(",")}
              id={id}
              modules={modules}
              value={owner}
              excludeId={commonOwner?.ownerId}
              disabled={isLoading}
              invalid={Boolean(fieldError)}
              describedBy={fieldError ? `${id}-error` : undefined}
              onChange={(next) => {
                setOwner(next);
                setFieldError(null);
              }}
            />
            {fieldError ? (
              <p role="alert" id={`${id}-error`} className="text-destructive">
                {fieldError}
              </p>
            ) : null}
          </div>
          <p className="text-muted-foreground">
            Open follow-ups of the current person move too.
          </p>
          {offerContacts ? (
            <div className="flex items-start gap-3">
              <Checkbox
                id={`${id}-contacts`}
                checked={withContacts}
                disabled={isLoading}
                aria-describedby={`${id}-contacts-help`}
                onCheckedChange={(checked) => {
                  setIncludeContacts(checked);
                  setOwner(null);
                  setFieldError(null);
                }}
              />
              <div className="grid gap-1">
                <Label htmlFor={`${id}-contacts`}>
                  Also reassign their contacts
                </Label>
                <p id={`${id}-contacts-help`} className="text-muted-foreground">
                  Contacts assigned to someone else stay with them.
                </p>
              </div>
            </div>
          ) : null}
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isLoading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!owner || isLoading}>
              {isLoading
                ? "Reassigning…"
                : single
                  ? "Reassign"
                  : `Reassign ${count}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
