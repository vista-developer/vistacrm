"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { isApiError } from "@/lib/api-error";
import { currencyName } from "@/lib/money";
import { useAddCurrencyMutation } from "@/store/api/settingsApi";

type Option = { code: string; name: string };

function AddCurrencyForm({
  available,
  onClose,
  onBusyChange,
}: {
  available: string[];
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const id = useId();
  const [add, { isLoading }] = useAddCurrencyMutation();
  const [choice, setChoice] = useState<Option | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const submitting = useRef(false);
  const options: Option[] = available.map((code) => ({
    code,
    name: currencyName(code),
  }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    setFieldError(null);
    setFormError(null);
    if (!choice) {
      setFieldError("Choose a currency from the list");
      return;
    }
    submitting.current = true;
    onBusyChange(true);
    try {
      await add(choice.code).unwrap();
      toast.success(`${choice.code} added`);
      onClose();
    } catch (err) {
      if (isApiError(err)) {
        const message = err.fieldErrors?.code?.join(". ");
        if (message) setFieldError(message);
        else setFormError(err.message);
      } else {
        setFormError("Something went wrong. Try again.");
      }
    } finally {
      submitting.current = false;
      onBusyChange(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void submit(e)}
      noValidate
      aria-busy={isLoading}
      className="grid gap-4"
    >
      <div aria-live="polite">
        {formError ? (
          <Alert variant="destructive">
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        ) : null}
      </div>
      <Field data-invalid={fieldError ? true : undefined}>
        <FieldLabel htmlFor={`${id}-currency`}>Currency</FieldLabel>
        <Combobox<Option>
          items={options}
          value={choice}
          disabled={isLoading}
          itemToStringLabel={(o) => `${o.code} · ${o.name}`}
          isItemEqualToValue={(a, b) => a.code === b.code}
          filter={(item, query) => {
            const q = query.trim().toLowerCase();
            return (
              q === "" ||
              item.code.toLowerCase().includes(q) ||
              item.name.toLowerCase().includes(q)
            );
          }}
          onValueChange={(next) => {
            setChoice(next ?? null);
            setFieldError(null);
          }}
        >
          <ComboboxInput
            id={`${id}-currency`}
            placeholder="Search by code or name, for example USD"
            showClear={choice !== null}
            disabled={isLoading}
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldError ? `${id}-error` : undefined}
          />
          <ComboboxContent>
            <ComboboxEmpty>No currency found.</ComboboxEmpty>
            <ComboboxList>
              {(option: Option) => (
                <ComboboxItem key={option.code} value={option}>
                  <span className="font-medium">{option.code}</span>
                  <span className="text-muted-foreground">{option.name}</span>
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
        {fieldError ? (
          <FieldError id={`${id}-error`} role="alert">
            {fieldError}
          </FieldError>
        ) : null}
      </Field>
      <DialogFooter>
        <Button
          type="button"
          variant="secondary"
          disabled={isLoading}
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={isLoading}>
          {isLoading ? "Adding…" : "Add currency"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Stays mounted and is driven by `open`; the form is keyed by `session`, so each opening is fresh. */
export function AddCurrencyDialog({
  open,
  session,
  available,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  available: string[];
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
      <DialogContent showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>Add a currency</DialogTitle>
          <DialogDescription>
            Once added, it can be chosen on deals at once. A currency you turned
            off earlier is added back the same way.
          </DialogDescription>
        </DialogHeader>
        <AddCurrencyForm
          key={session}
          available={available}
          onClose={onClose}
          onBusyChange={setBusy}
        />
      </DialogContent>
    </Dialog>
  );
}
