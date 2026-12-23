"use client";

import { useRef, useState, type ReactNode } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { isApiError } from "@/lib/api-error";
import { useAppDispatch } from "@/store";
import { baseApi } from "@/store/api/baseApi";

/**
 * The frame of the service dialogs. It stays mounted and is driven by `open`; the form inside is
 * keyed by the caller's `session`, so each opening starts fresh. It cannot be dismissed while a
 * form inside is saving (`setBusy`).
 */
export function ServiceDialogShell({
  open,
  onClose,
  onExited,
  children,
}: {
  open: boolean;
  onClose: () => void;
  onExited: () => void;
  children: (setBusy: (busy: boolean) => void) => ReactNode;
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
      <DialogContent showCloseButton={!busy} className="sm:max-w-md">
        {children(setBusy)}
      </DialogContent>
    </Dialog>
  );
}

export type SubmitFailure = {
  message: string;
  /** The server was right that someone else changed it (412 or 428). */
  stale: boolean;
};

/**
 * Submit state of a dialog form: one request at a time, a pending flag, and the failure split into
 * field messages (next to the fields) and a general one. `run` resolves true when it worked.
 */
export function useDialogSubmit(setBusy: (busy: boolean) => void) {
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<SubmitFailure | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const submitting = useRef(false);

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    if (submitting.current) return false;
    submitting.current = true;
    setPending(true);
    setBusy(true);
    setFailure(null);
    setFieldErrors({});
    try {
      await action();
      return true;
    } catch (caught) {
      if (isApiError(caught)) {
        const fields: Record<string, string> = {};
        for (const [key, messages] of Object.entries(
          caught.fieldErrors ?? {},
        )) {
          if (messages[0]) fields[key] = messages[0];
        }
        setFieldErrors(fields);
        if (Object.keys(fields).length === 0) {
          setFailure({
            message: caught.message,
            stale: caught.status === 412 || caught.status === 428,
          });
        }
      } else {
        setFailure({ message: "Something went wrong. Try again.", stale: false });
      }
      return false;
    } finally {
      submitting.current = false;
      setPending(false);
      setBusy(false);
    }
  }

  return {
    pending,
    failure,
    fieldErrors,
    run,
    clearField: (key: string) =>
      setFieldErrors((e) => {
        if (!e[key]) return e;
        const copy = { ...e };
        delete copy[key];
        return copy;
      }),
  };
}

/** A general failure, with Reload when the record was changed by someone else. */
export function DialogFailure({
  failure,
  onReload,
}: {
  failure: SubmitFailure | null;
  /** Closes the dialog; the lists read again so it opens on the saved version. */
  onReload: () => void;
}) {
  const dispatch = useAppDispatch();
  return (
    <div aria-live="polite">
      {failure ? (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center gap-3">
            {failure.message}
            {failure.stale ? (
              <Button
                type="button"
                size="sm"
                className="max-md:h-11"
                variant="secondary"
                onClick={() => {
                  dispatch(
                    baseApi.util.invalidateTags([
                      "ServiceCycle",
                      "ClientService",
                    ]),
                  );
                  onReload();
                }}
              >
                Reload
              </Button>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}

/** The message under a field. */
export function FieldMessage({ id, text }: { id: string; text?: string }) {
  return text ? (
    <p id={id} role="alert" className="text-sm text-destructive">
      {text}
    </p>
  ) : null;
}
