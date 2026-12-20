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
import { isApiError } from "@/lib/api-error";
import { useCreateQuotationMutation } from "@/store/api/quotationsApi";
import type { QuotationDetail, QuotationTemplateOption } from "@/types";

function Body({
  dealId,
  options,
  onClose,
  onCreated,
}: {
  dealId: string;
  options: QuotationTemplateOption[];
  onClose: () => void;
  onCreated: (quotation: QuotationDetail) => void;
}) {
  const uid = useId();
  const [create, { isLoading }] = useCreateQuotationMutation();
  const [chosen, setChosen] = useState<string | null>(null);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const value = chosen ?? (options.find((o) => o.isDefault) ?? options[0])?.id ?? "";
  const selected = options.find((o) => o.id === value);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || !value) return;
    submitting.current = true;
    setError("");
    try {
      const created = await create({ dealId, templateId: value }).unwrap();
      toast.success("Quotation created");
      onClose();
      onCreated(created);
    } catch (failure) {
      setError(
        isApiError(failure)
          ? (failure.fieldErrors?.templateId?.[0] ?? failure.message)
          : "Could not create the quotation. Try again.",
      );
    } finally {
      submitting.current = false;
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Create quotation</DialogTitle>
        <DialogDescription>
          Choose the template to start from. The draft copies its text, so changing
          the template later does not change this quotation.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-1.5">
        <Label htmlFor={`${uid}-template`}>Template</Label>
        <OptionSelect
          id={`${uid}-template`}
          value={value}
          options={options.map((o) => ({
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
      <div aria-live="polite">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={isLoading} onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={isLoading || !value}>
          {isLoading ? "Creating…" : "Create"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Picks the template for a new quotation (the default is preselected). Stays mounted and is driven by `open`. */
export function CreateQuotationDialog({
  open,
  session,
  dealId,
  options,
  onClose,
  onExited,
  onCreated,
}: {
  open: boolean;
  session: number;
  dealId: string;
  options: QuotationTemplateOption[];
  onClose: () => void;
  onExited: () => void;
  onCreated: (quotation: QuotationDetail) => void;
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
        <Body
          key={session}
          dealId={dealId}
          options={options}
          onClose={onClose}
          onCreated={onCreated}
        />
      </DialogContent>
    </Dialog>
  );
}
