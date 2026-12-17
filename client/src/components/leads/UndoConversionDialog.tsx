"use client";

import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ScrollDialogContent } from "@/components/common/ScrollDialogContent";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { isApiError } from "@/lib/api-error";
import { useAppDispatch } from "@/store";
import {
  useGetUndoPreviewQuery,
  useUndoConversionMutation,
} from "@/store/api/leadConversionApi";
import { leadsApi } from "@/store/api/leadsApi";
import type {
  LeadDetail,
  UndoItem,
  UndoKind,
  UndoPreview,
  UndoReason,
} from "@/types";

const KIND_LABEL: Record<UndoKind, string> = {
  ACCOUNT: "Company",
  CONTACT: "Contact",
  DEAL: "Deal",
};
/** The order the toast names things in. */
const KIND_ORDER: UndoKind[] = ["ACCOUNT", "CONTACT", "DEAL"];
const BLOCKED_TEXT = {
  WON: "This lead's deal is won, so the conversion can't be undone.",
  LOST: "This lead's deal is lost, so the conversion can't be undone. Reopen the deal first.",
} as const;
const names = new Intl.ListFormat("en-GB", { type: "conjunction" });

const REASON_TEXT: Record<Exclude<UndoReason, "HIDDEN">, string> = {
  NOT_CREATED: "Not added by this conversion, as far as we can tell.",
  NO_PERMISSION: "You don't have permission to delete it.",
  CLIENT: "This company is a client.",
  OTHER_CONTACTS: "Other contacts are at this company.",
  OTHER_DEALS: "Other deals use it.",
  OTHER_LEADS: "Another lead was converted into it.",
  OTHER_COMPANIES: "Other companies belong to it.",
  OTHER_RECORDS:
    "It has its own notes, calls, follow-ups, files or other records.",
};

function reasonText(kind: UndoKind, reason: UndoReason) {
  return reason === "HIDDEN"
    ? `A ${KIND_LABEL[kind].toLowerCase()} you can't see.`
    : REASON_TEXT[reason];
}

function phrase(kinds: UndoKind[]) {
  return names.format(
    KIND_ORDER.filter((kind) => kinds.includes(kind)).map(
      (kind, i) => `${i === 0 ? "the " : ""}${KIND_LABEL[kind].toLowerCase()}`,
    ),
  );
}

export function UndoConversionDialog({
  lead,
  open,
  onClose,
}: {
  lead: LeadDetail;
  open: boolean;
  onClose: () => void;
}) {
  const uid = useId();
  const dispatch = useAppDispatch();
  const {
    currentData: preview,
    error: loadError,
    isFetching,
    refetch,
  } = useGetUndoPreviewQuery(lead.id, {
    skip: !open,
    refetchOnMountOrArgChange: true,
  });
  const [undo, { isLoading: saving }] = useUndoConversionMutation();
  // Only what the person unticked; everything else is ticked.
  const [unticked, setUnticked] = useState<ReadonlySet<UndoKind>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);

  /** The dialog unmounts at once, so hand focus to something that still exists. */
  function finish() {
    onClose();
    window.setTimeout(
      () => document.getElementById("lead-heading")?.focus(),
      50,
    );
  }

  // The conversion is gone or changed: say so and close.
  const gone =
    isApiError(loadError) &&
    (loadError.status === 409 || loadError.status === 404)
      ? loadError.message
      : null;
  useEffect(() => {
    if (!gone) return;
    toast.error(gone);
    dispatch(leadsApi.util.invalidateTags([{ type: "Lead", id: lead.id }]));
    onClose();
    window.setTimeout(
      () => document.getElementById("lead-heading")?.focus(),
      50,
    );
  }, [gone, dispatch, lead.id, onClose]);

  const items = preview?.items ?? [];
  const byKind = new Map(items.map((item) => [item.kind, item]));

  // An item is deleted when it can be, is ticked, and everything it needs is deleted too.
  const deletes = (kind: UndoKind, seen: UndoKind[] = []): boolean => {
    const item = byKind.get(kind);
    if (!item || !item.canDelete || !item.id || seen.includes(kind))
      return false;
    return (
      !unticked.has(kind) &&
      item.needs.every((need) => deletes(need, [...seen, kind]))
    );
  };
  const blockedBy = (item: UndoItem) =>
    item.needs.find((need) => !deletes(need));

  const deletable = items.filter((item) => item.canDelete && item.id);
  const staying = items.filter((item) => !(item.canDelete && item.id));
  const anyDelete = KIND_ORDER.some((kind) => deletes(kind));
  const blocked = preview?.blocked ?? null;
  const ready = Boolean(preview) && !loadError && !isFetching && !blocked;

  async function submit(current: UndoPreview) {
    if (lock.current || saving) return;
    lock.current = true;
    setError(null);
    try {
      const result = await undo({
        id: lead.id,
        convertedAt: current.convertedAt,
        deleteAccount: deletes("ACCOUNT"),
        deleteContact: deletes("CONTACT"),
        deleteDeal: deletes("DEAL"),
      }).unwrap();
      const kept = result.kept.length
        ? ` ${phrase(result.kept).replace(/^./, (c) => c.toUpperCase())} ${
            result.kept.length > 1 ? "were" : "was"
          } kept because ${result.kept.length > 1 ? "they are" : "it is"} in use.`
        : "";
      toast.success(
        `Conversion undone.${
          result.deleted.length
            ? ` ${phrase(result.deleted).replace(/^./, (c) => c.toUpperCase())} ${
                result.deleted.length > 1 ? "were" : "was"
              } deleted.`
            : ""
        }${kept}`,
      );
      finish();
    } catch (failure) {
      setError(
        isApiError(failure)
          ? failure.message
          : "Could not undo the conversion. Try again.",
      );
      // Show what is true now; a gone conversion closes the dialog from the effect above.
      void refetch();
    } finally {
      lock.current = false;
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !saving) finish();
      }}
    >
      <ScrollDialogContent
        className="gap-4 sm:max-w-md"
        showCloseButton={!saving}
      >
        <DialogHeader className="pe-6">
          <DialogTitle>Undo conversion?</DialogTitle>
          {blocked ? (
            <DialogDescription className="sr-only">
              This conversion can&apos;t be undone.
            </DialogDescription>
          ) : (
            <DialogDescription className="wrap-anywhere">
              {lead.name} goes back to Qualified with its notes and files. You
              can convert it again.
            </DialogDescription>
          )}
        </DialogHeader>
        <form
          className="grid min-w-0 gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            if (preview && ready) void submit(preview);
          }}
        >
          {!preview && !loadError && (
            <div
              className="grid gap-3"
              aria-busy="true"
              aria-label="Loading what this conversion created"
            >
              <Skeleton className="h-10 w-3/4" />
              <Skeleton className="h-10 w-2/3" />
              <Skeleton className="h-10 w-1/2" />
            </div>
          )}
          {loadError && !gone && (
            <Alert variant="destructive">
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                {isApiError(loadError)
                  ? loadError.message
                  : "Could not load what this conversion created."}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isFetching}
                  onClick={() => void refetch()}
                >
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          )}
          {preview && !loadError && blocked && (
            <p role="status" className="wrap-anywhere">
              {BLOCKED_TEXT[blocked]}
            </p>
          )}
          {preview && !loadError && !blocked && (
            <>
              <section aria-labelledby={`${uid}-delete`} className="grid gap-3">
                <h3 id={`${uid}-delete`} className="font-semibold">
                  Delete permanently
                </h3>
                {deletable.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Nothing will be deleted.
                  </p>
                ) : (
                  <>
                    <ul className="grid gap-3">
                      {deletable.map((item) => {
                        const blocker = blockedBy(item);
                        const checked = deletes(item.kind);
                        const key = `${uid}-${item.kind}`;
                        return (
                          <li
                            key={item.kind}
                            className="flex items-start gap-3"
                          >
                            <Checkbox
                              id={key}
                              className="mt-0.5"
                              checked={checked}
                              disabled={saving || Boolean(blocker)}
                              aria-describedby={`${key}-note`}
                              onCheckedChange={(next) =>
                                setUnticked((prev) => {
                                  const copy = new Set(prev);
                                  if (next) copy.delete(item.kind);
                                  else copy.add(item.kind);
                                  return copy;
                                })
                              }
                            />
                            <div className="grid min-w-0 gap-0.5">
                              <Label
                                htmlFor={key}
                                className="flex flex-wrap items-baseline gap-x-2"
                              >
                                <span className="wrap-anywhere">
                                  {item.name ?? KIND_LABEL[item.kind]}
                                </span>
                                <span className="font-normal text-muted-foreground">
                                  {KIND_LABEL[item.kind]}
                                </span>
                              </Label>
                              <p
                                id={`${key}-note`}
                                className="text-sm text-muted-foreground"
                              >
                                {blocker
                                  ? `Stays, because its ${KIND_LABEL[blocker].toLowerCase()} stays.`
                                  : item.changed
                                    ? "Changed since the conversion."
                                    : null}
                              </p>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    <p className="text-sm font-medium text-destructive">
                      This can&apos;t be reversed. Untick anything you want to
                      keep.
                    </p>
                  </>
                )}
              </section>
              {staying.length > 0 && (
                <section aria-labelledby={`${uid}-stay`} className="grid gap-3">
                  <h3 id={`${uid}-stay`} className="font-semibold">
                    These stay as they are
                  </h3>
                  <ul className="grid gap-3">
                    {staying.map((item) => (
                      <li key={item.kind} className="grid min-w-0 gap-0.5">
                        <p className="flex flex-wrap items-baseline gap-x-2">
                          {item.name && (
                            <span className="font-medium wrap-anywhere">
                              {item.name}
                            </span>
                          )}
                          <span className="text-muted-foreground">
                            {KIND_LABEL[item.kind]}
                          </span>
                        </p>
                        {item.reasons.map((reason) => (
                          <p
                            key={reason}
                            className="text-sm text-muted-foreground"
                          >
                            {reasonText(item.kind, reason)}
                          </p>
                        ))}
                        {item.archived && item.kind !== "DEAL" && (
                          <p className="text-sm text-muted-foreground">
                            It is archived. Unarchive it before using the same
                            details again.
                          </p>
                        )}
                        {item.kind === "DEAL" && (
                          <p className="text-sm text-muted-foreground">
                            It will no longer be linked to this lead.
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
          {error && !blocked && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={finish}
            >
              {blocked ? "Close" : "Cancel"}
            </Button>
            {!blocked && (
              <Button
                type="submit"
                variant={anyDelete ? "destructive" : "default"}
                disabled={!ready || saving}
              >
                {saving
                  ? "Undoing…"
                  : anyDelete
                    ? "Undo and delete"
                    : "Undo conversion"}
              </Button>
            )}
          </DialogFooter>
        </form>
      </ScrollDialogContent>
    </Dialog>
  );
}
