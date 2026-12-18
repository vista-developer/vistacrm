"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { isApiError } from "@/lib/api-error";

type Target = { id: string; name: string };

type ConfirmProps<T extends Target> = {
  open: boolean;
  session: number;
  item: T | null;
  /** "service" or "package". */
  noun: string;
  /** Runs the request; a rejection is shown in the dialog. */
  onConfirm: (item: T) => Promise<unknown>;
  onClose: () => void;
  onExited: () => void;
};

/**
 * Shared body of the archive and delete questions. Stays mounted and is driven by `open`; keep
 * `item` set until `onExited`. It cannot be dismissed while the request runs.
 */
function ConfirmDialog<T extends Target>({
  open,
  session,
  item,
  noun,
  title,
  description,
  action,
  pendingAction,
  destructive,
  done,
  onConfirm,
  onClose,
  onExited,
}: ConfirmProps<T> & {
  title: string;
  description: string;
  action: string;
  pendingAction: string;
  destructive?: boolean;
  /** The toast after success. */
  done: (name: string) => string;
}) {
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);
  // Tied to the opening it came from, so it never shows for another one.
  const [errorState, setErrorState] = useState<{
    session: number;
    message: string;
  } | null>(null);
  const error = errorState?.session === session ? errorState.message : null;

  async function confirm() {
    if (!item || submitting.current) return;
    submitting.current = true;
    setLoading(true);
    setErrorState(null);
    try {
      await onConfirm(item);
      toast.success(done(item.name));
      onClose();
    } catch (err) {
      if (isApiError(err) && err.status === 404) {
        toast.error(`This ${noun} no longer exists.`);
        onClose();
        return;
      }
      setErrorState({
        session,
        message: isApiError(err)
          ? err.message
          : "Something went wrong. Try again.",
      });
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (loading) return;
        if (!next) onClose();
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) {
          setErrorState(null);
          onExited();
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <div aria-live="polite">
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={loading}>Cancel</AlertDialogCancel>
          <Button
            variant={destructive ? "destructive" : "default"}
            onClick={() => void confirm()}
            disabled={loading}
          >
            {loading ? pendingAction : action}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function ArchiveCatalogItemDialog<T extends Target>(props: ConfirmProps<T>) {
  return (
    <ConfirmDialog
      {...props}
      title={`Archive ${props.item?.name ?? ""}?`}
      description="It won't be offered on new deals and quotations. Packages and deals that have it keep it. You can unarchive it at any time."
      action="Archive"
      pendingAction="Archiving…"
      done={(name) => `${name} archived`}
    />
  );
}

export function DeleteCatalogItemDialog<T extends Target>(props: ConfirmProps<T>) {
  return (
    <ConfirmDialog
      {...props}
      title={`Delete ${props.item?.name ?? ""}?`}
      description="This can't be undone. Archive it instead if you may need it again."
      action="Delete"
      pendingAction="Deleting…"
      destructive
      done={(name) => `${name} deleted`}
    />
  );
}
