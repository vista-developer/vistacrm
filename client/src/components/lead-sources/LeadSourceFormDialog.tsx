"use client";

import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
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
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  useCreateLeadSourceMutation,
  useUpdateLeadSourceMutation,
} from "@/store/api/leadSourcesApi";
import { isApiError } from "@/lib/api-error";
import { LEAD_SOURCE_NAME_MAX_LENGTH } from "@/lib/constants";
import { applyApiError } from "@/lib/form-errors";
import type { LeadSource } from "@/types";

const sourceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(
      LEAD_SOURCE_NAME_MAX_LENGTH,
      `Name must be ${LEAD_SOURCE_NAME_MAX_LENGTH} characters or fewer`,
    ),
});

type SourceValues = z.infer<typeof sourceSchema>;

/**
 * Add (no `source`) or rename. Stays mounted and is driven by `open`; the form inside is keyed by
 * `session`, so it starts empty each time. It cannot be dismissed while saving.
 */
export function LeadSourceFormDialog({
  open,
  session,
  source,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  source: LeadSource | null;
  onClose: () => void;
  onExited: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (!next) onClose();
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onExited();
      }}
    >
      <DialogContent showCloseButton={!busy}>
        <SourceForm
          key={session}
          source={source}
          onClose={onClose}
          onBusyChange={setBusy}
        />
      </DialogContent>
    </Dialog>
  );
}

function SourceForm({
  source,
  onClose,
  onBusyChange,
}: {
  source: LeadSource | null;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [createSource] = useCreateLeadSourceMutation();
  const [updateSource] = useUpdateLeadSourceMutation();
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<SourceValues>({
    resolver: zodResolver(sourceSchema),
    defaultValues: { name: source?.name ?? "" },
  });

  function setBusyState(next: boolean) {
    setSaving(next);
    onBusyChange(next);
  }

  async function onSubmit(values: SourceValues) {
    if (submitting.current) return;
    submitting.current = true;
    setBusyState(true);
    setFormError(null);
    try {
      if (source) {
        if (values.name === source.name) {
          onClose();
          return;
        }
        await updateSource({ id: source.id, name: values.name }).unwrap();
        toast.success("Lead source renamed");
      } else {
        await createSource({ name: values.name }).unwrap();
        toast.success("Lead source added");
      }
      onClose();
    } catch (err) {
      if (isApiError(err) && err.status === 404) {
        toast.error("This lead source no longer exists.");
        onClose();
        return;
      }
      applyApiError<SourceValues>(err, {
        setError,
        setFormError,
        fields: ["name"],
        fieldFor: (e) =>
          e.status === 409 && /name/i.test(e.message) ? "name" : null,
      });
    } finally {
      submitting.current = false;
      setBusyState(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{source ? "Rename lead source" : "Add lead source"}</DialogTitle>
        <DialogDescription>
          Staff pick from these when they add a lead.
        </DialogDescription>
      </DialogHeader>
      <form
        onSubmit={(event) => void handleSubmit(onSubmit)(event)}
        noValidate
        aria-busy={saving}
      >
        <FieldGroup>
          <div aria-live="polite">
            {formError ? (
              <Alert variant="destructive">
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            ) : null}
          </div>
          <Field data-invalid={errors.name ? true : undefined}>
            <FieldLabel htmlFor="lead-source-name">Name</FieldLabel>
            <Input
              id="lead-source-name"
              autoComplete="off"
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? "lead-source-name-error" : undefined}
              {...register("name")}
            />
            {errors.name ? (
              <FieldError id="lead-source-name-error" role="alert">
                {errors.name.message}
              </FieldError>
            ) : null}
          </Field>
        </FieldGroup>
        <DialogFooter className="mt-6">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Saving…" : source ? "Save name" : "Add source"}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
