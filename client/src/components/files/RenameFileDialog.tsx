"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { isApiError } from "@/lib/api-error";
import { splitFileName } from "@/lib/attachments";
import { ATTACHMENT_FILE_NAME_MAX_LENGTH } from "@/lib/constants";
import { useRenameFileMutation } from "@/store/api/attachmentsApi";
import type { RecordFile } from "@/types";

function RenameForm({
  file,
  onBusy,
  onClose,
}: {
  file: RecordFile;
  onBusy: (busy: boolean) => void;
  onClose: (renamed: boolean) => void;
}) {
  const id = useId();
  const { base, ext } = splitFileName(file.fileName);
  const [name, setName] = useState(base);
  const [error, setError] = useState("");
  const [rename, { isLoading }] = useRenameFileMutation();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (isLoading) return;
    if (!name.trim()) {
      setError("Enter a file name");
      return;
    }
    if (name.trim() === base) {
      onClose(false);
      return;
    }
    setError("");
    onBusy(true);
    try {
      await rename({
        entity: file.home.entity,
        id: file.home.id,
        fileId: file.id,
        fileName: name,
      }).unwrap();
      onClose(true);
    } catch (failure) {
      setError(
        isApiError(failure)
          ? (failure.fieldErrors?.fileName?.[0] ?? failure.message)
          : "Could not rename the file. Try again.",
      );
    } finally {
      onBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Rename file</DialogTitle>
        <DialogDescription className="sr-only">
          Change the name of this file. The file type stays the same.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        <Label htmlFor={id}>File name</Label>
        <InputGroup>
          <InputGroupInput
            id={id}
            value={name}
            autoFocus
            autoComplete="off"
            maxLength={
              ATTACHMENT_FILE_NAME_MAX_LENGTH - (ext ? ext.length + 1 : 0)
            }
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(event) => setName(event.target.value)}
            onFocus={(event) => event.currentTarget.select()}
          />
          {ext && (
            <InputGroupAddon align="inline-end">
              <InputGroupText>.{ext}</InputGroupText>
            </InputGroupAddon>
          )}
        </InputGroup>
        {error && (
          <p
            id={`${id}-error`}
            role="alert"
            className="text-sm text-destructive"
          >
            {error}
          </p>
        )}
      </div>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={isLoading}
          onClick={() => onClose(false)}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={isLoading}>
          {isLoading ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * One field with the name; the extension stands behind it as fixed text. The form leaves with the
 * dialog, so it is fresh every time; the file is kept until then, so it doesn't go blank closing. `onClose(true)` after a rename.
 */
export function RenameFileDialog({
  file,
  onClose,
}: {
  file: RecordFile | null;
  onClose: (renamed: boolean) => void;
}) {
  const [shown, setShown] = useState(file);
  if (file && file !== shown) setShown(file);
  // Closing while it is being saved would hide the result.
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={file !== null}
      onOpenChange={(open) => {
        if (!open && !busy) onClose(false);
      }}
    >
      <DialogContent className="sm:max-w-md">
        {shown && (
          <RenameForm
            key={shown.id}
            file={shown}
            onBusy={setBusy}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
