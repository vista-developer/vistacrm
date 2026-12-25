"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import { UserAvatar } from "@/components/common/UserAvatar";
import { AvatarCropDialog } from "@/components/profile/AvatarCropDialog";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Progress,
  ProgressLabel,
  ProgressValue,
} from "@/components/ui/progress";
import { isApiError } from "@/lib/api-error";
import { AVATAR_ACCEPT, checkAvatarSource } from "@/lib/avatar";
import { registerUploadProgress } from "@/lib/upload-fetch";
import type { AvatarRef } from "@/types";

/**
 * A person's picture with Upload (or Replace) and Remove. Choosing a file opens the crop dialog;
 * saving there uploads at once, on its own, not with a form's Save. Shared by `/profile` and the
 * admin's edit dialog: `onUpload` and `onRemove` decide whose picture it is and must throw when
 * the server refuses. The client checks type and size for a quick message; the server decides.
 */
export function AvatarField({
  person,
  onUpload,
  onRemove,
  disabled,
  size = "xl",
  idPrefix = "avatar",
  stacked = false,
}: {
  person: { name: string; avatar: AvatarRef | null };
  onUpload: (file: File, progressKey: string) => Promise<void>;
  onRemove: () => Promise<void>;
  disabled?: boolean;
  size?: "lg" | "xl";
  idPrefix?: string;
  /** Picture above the buttons even on wide screens (a narrow column). */
  stacked?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState<File | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [removing, setRemoving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState("");
  const [dialogError, setDialogError] = useState("");
  const uploading = percent !== null;
  const busy = uploading || removing || Boolean(disabled);
  const hasPicture = person.avatar !== null;

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // So the same file can be chosen again after a failure.
    event.target.value = "";
    if (!file || busy) return;
    const problem = checkAvatarSource(file);
    if (problem) {
      setError(problem);
      return;
    }
    setError("");
    setDialogError("");
    setSource(file);
  }

  async function upload(cropped: File) {
    setDialogError("");
    setPercent(0);
    const progress = registerUploadProgress((loaded, total) =>
      setPercent(
        total > 0 ? Math.min(100, Math.floor((loaded / total) * 100)) : 0,
      ),
    );
    try {
      await onUpload(cropped, progress.key);
      toast.success("Picture saved");
      setSource(null);
    } catch (failure) {
      setDialogError(
        isApiError(failure)
          ? (failure.fieldErrors?.file?.[0] ?? failure.message)
          : "The picture could not be saved. Try again.",
      );
    } finally {
      progress.release();
      setPercent(null);
    }
  }

  async function confirmRemove() {
    if (removing) return;
    setError("");
    setRemoving(true);
    try {
      await onRemove();
      toast.success("Picture removed");
    } catch (failure) {
      setError(
        isApiError(failure)
          ? failure.message
          : "The picture could not be removed. Try again.",
      );
    } finally {
      setRemoving(false);
      setConfirmOpen(false);
    }
  }

  return (
    <div
      className={
        stacked
          ? "flex flex-col items-start gap-4"
          : "flex flex-col gap-4 sm:flex-row sm:items-center"
      }
    >
      <UserAvatar person={person} size={size} />
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            id={`${idPrefix}-file`}
            type="file"
            accept={AVATAR_ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={choose}
          />
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            {hasPicture ? "Replace picture" : "Upload picture"}
          </Button>
          {hasPicture ? (
            <Button
              type="button"
              variant="ghost"
              className="text-destructive"
              disabled={busy}
              onClick={() => setConfirmOpen(true)}
            >
              Remove
            </Button>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground">
          PNG, JPEG or WebP. You can move and zoom it before saving.
        </p>
        {uploading && !source ? (
          <Progress value={percent} className="max-w-xs">
            <ProgressLabel>Uploading</ProgressLabel>
            <ProgressValue />
          </Progress>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>

      {source ? (
        <AvatarCropDialog
          file={source}
          saving={uploading}
          error={dialogError}
          onCancel={() => setSource(null)}
          onSave={(cropped) => void upload(cropped)}
        />
      ) : null}

      <AlertDialog
        open={confirmOpen}
        onOpenChange={(next) => {
          if (!next && !removing) setConfirmOpen(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove the picture?</AlertDialogTitle>
            <AlertDialogDescription>
              People will see initials instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removing}>Cancel</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={removing}
              onClick={() => void confirmRemove()}
            >
              {removing ? "Removing…" : "Remove picture"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
