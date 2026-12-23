"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { OptionSelect } from "@/components/common/OptionSelect";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { isApiError } from "@/lib/api-error";
import { versionLabel } from "@/lib/quotations";
import { useApplyQuotationTemplateMutation } from "@/store/api/quotationsApi";
import { useQuotationTemplateOptionsQuery } from "@/store/api/quotationTemplatesApi";
import type { QuotationDetail } from "@/types";

function Body({
  quotation,
  dirty,
  onClose,
  onReload,
}: {
  quotation: QuotationDetail;
  dirty: boolean;
  onClose: () => void;
  onReload: () => void;
}) {
  const uid = useId();
  const options = useQuotationTemplateOptionsQuery();
  const [apply, { isLoading }] = useApplyQuotationTemplateMutation();
  const currentId = quotation.document?.template.id ?? null;
  const [chosen, setChosen] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; stale: boolean } | null>(null);
  const submitting = useRef(false);

  const list = options.data ?? [];
  const value =
    chosen ??
    (currentId && list.some((o) => o.id === currentId) ? currentId : (list[0]?.id ?? ""));
  const selected = list.find((o) => o.id === value);
  const unchanged = value === currentId;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || !value || unchanged) return;
    submitting.current = true;
    setError(null);
    try {
      await apply({
        id: quotation.id,
        dealId: quotation.deal.id,
        version: quotation.updatedAt,
        templateId: value,
      }).unwrap();
      toast.success("Template changed");
      onClose();
    } catch (failure) {
      if (!isApiError(failure)) {
        setError({ message: "Could not change the template. Try again.", stale: false });
      } else if (failure.status === 412) {
        setError({
          message: "This quotation was just changed. Reload and try again.",
          stale: true,
        });
      } else {
        setError({
          message: failure.fieldErrors?.templateId?.[0] ?? failure.message,
          stale: failure.status === 404 || failure.status === 409,
        });
      }
    } finally {
      submitting.current = false;
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Change template</DialogTitle>
        <DialogDescription>
          {versionLabel(quotation.number, quotation.version)} uses{" "}
          {quotation.document?.template.name ?? "no template"}.
        </DialogDescription>
      </DialogHeader>

      {options.isLoading ? (
        <Skeleton className="h-10 w-full" aria-label="Loading templates" />
      ) : options.isError || list.length === 0 ? (
        <div className="flex flex-col items-start gap-3">
          <Alert variant="destructive">
            <AlertDescription>
              {options.isError
                ? "The templates could not be loaded."
                : "There are no active templates to choose from."}
            </AlertDescription>
          </Alert>
          {options.isError ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={options.isFetching}
              onClick={() => void options.refetch()}
            >
              Retry
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-template`}>Template</Label>
          <OptionSelect
            id={`${uid}-template`}
            value={value}
            options={list.map((o) => ({
              value: o.id,
              label: o.isDefault ? `${o.name} (default)` : o.name,
            }))}
            disabled={isLoading}
            onChange={setChosen}
          />
          {selected?.description ? (
            <p className="text-sm text-muted-foreground">{selected.description}</p>
          ) : null}
        </div>
      )}

      <Alert>
        <AlertDescription>
          The introduction, scope and terms of this draft will be replaced by the
          new template&apos;s. Lines and prices stay.
          {dirty ? " Changes you have not saved will be lost." : ""}
        </AlertDescription>
      </Alert>

      <div aria-live="polite">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-wrap items-center gap-3">
              {error.message}
              {error.stale ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    onReload();
                    onClose();
                  }}
                >
                  Reload
                </Button>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" disabled={isLoading} onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={isLoading || !value || unchanged}>
          {isLoading ? "Changing…" : "Change template"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Switches a draft to another template; stays mounted and is driven by `open`. */
export function ChangeTemplateDialog({
  open,
  session,
  quotation,
  dirty,
  onClose,
  onExited,
  onReload,
}: {
  open: boolean;
  session: number;
  quotation: QuotationDetail | null;
  /** The editor has unsaved changes, which the change discards. */
  dirty: boolean;
  onClose: () => void;
  onExited: () => void;
  onReload: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onExited();
      }}
    >
      <DialogContent className="sm:max-w-md">
        {quotation ? (
          <Body
            key={session}
            quotation={quotation}
            dirty={dirty}
            onClose={onClose}
            onReload={onReload}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
