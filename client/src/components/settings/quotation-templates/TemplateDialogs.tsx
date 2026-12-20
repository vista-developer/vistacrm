"use client";

import { useId, useRef, useState, type FormEvent } from "react";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { isApiError } from "@/lib/api-error";
import {
  TEMPLATE_DESCRIPTION_MAX_LENGTH,
  TEMPLATE_NAME_MAX_LENGTH,
} from "@/lib/constants";
import {
  useArchiveQuotationTemplateMutation,
  useCreateQuotationTemplateMutation,
  useDuplicateQuotationTemplateMutation,
} from "@/store/api/quotationTemplatesApi";
import type { QuotationTemplateDetail } from "@/types";

type NameErrors = { name?: string; description?: string };

const collapse = (text: string) => text.trim().replace(/\s+/g, " ");

function checkName(name: string, description?: string): NameErrors {
  const errors: NameErrors = {};
  const clean = collapse(name);
  if (!clean) errors.name = "Enter a name";
  else if (clean.length > TEMPLATE_NAME_MAX_LENGTH)
    errors.name = `Use ${TEMPLATE_NAME_MAX_LENGTH} characters or fewer`;
  if (description && description.trim().length > TEMPLATE_DESCRIPTION_MAX_LENGTH)
    errors.description = `Use ${TEMPLATE_DESCRIPTION_MAX_LENGTH} characters or fewer`;
  return errors;
}

/** Puts a failed save where it belongs: field errors on the fields, a taken name on the name. */
function placeFailure(failure: unknown): {
  errors: NameErrors;
  message: string | null;
} {
  if (!isApiError(failure))
    return { errors: {}, message: "Could not save. Try again." };
  const errors: NameErrors = {};
  const name = failure.fieldErrors?.name?.[0];
  const description = failure.fieldErrors?.description?.[0];
  if (name) errors.name = name;
  if (description) errors.description = description;
  if (failure.status === 409 && !name && /name/i.test(failure.message)) {
    errors.name = failure.message;
  }
  return {
    errors,
    message: Object.keys(errors).length > 0 ? null : failure.message,
  };
}

function NameForm({
  title,
  description,
  submitLabel,
  pendingLabel,
  initialName,
  withDescription,
  onSubmit,
  onClose,
}: {
  title: string;
  description: string;
  submitLabel: string;
  pendingLabel: string;
  initialName: string;
  withDescription: boolean;
  onSubmit: (name: string, description: string | null) => Promise<void>;
  onClose: () => void;
}) {
  const uid = useId();
  const [name, setName] = useState(initialName);
  const [about, setAbout] = useState("");
  const [errors, setErrors] = useState<NameErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    const found = checkName(name, about);
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length > 0) return;
    submitting.current = true;
    setPending(true);
    try {
      await onSubmit(collapse(name), about.trim() || null);
    } catch (error) {
      const placed = placeFailure(error);
      setErrors(placed.errors);
      setFailure(placed.message);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-1.5">
        <Label htmlFor={`${uid}-name`}>Name</Label>
        <Input
          id={`${uid}-name`}
          value={name}
          maxLength={TEMPLATE_NAME_MAX_LENGTH}
          disabled={pending}
          autoFocus
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? `${uid}-name-error` : undefined}
          onChange={(e) => {
            setName(e.target.value);
            setErrors((prev) => ({ ...prev, name: undefined }));
          }}
        />
        {errors.name ? (
          <p id={`${uid}-name-error`} role="alert" className="text-sm text-destructive">
            {errors.name}
          </p>
        ) : null}
      </div>
      {withDescription ? (
        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-description`}>Description (optional)</Label>
          <Textarea
            id={`${uid}-description`}
            rows={3}
            value={about}
            maxLength={TEMPLATE_DESCRIPTION_MAX_LENGTH}
            disabled={pending}
            aria-invalid={errors.description ? true : undefined}
            aria-describedby={errors.description ? `${uid}-description-error` : undefined}
            onChange={(e) => {
              setAbout(e.target.value);
              setErrors((prev) => ({ ...prev, description: undefined }));
            }}
          />
          {errors.description ? (
            <p
              id={`${uid}-description-error`}
              role="alert"
              className="text-sm text-destructive"
            >
              {errors.description}
            </p>
          ) : null}
        </div>
      ) : null}
      <div aria-live="polite">
        {failure ? (
          <Alert variant="destructive">
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        ) : null}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? pendingLabel : submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** New template: a name and a description; it starts from the standard content and opens in the editor. */
export function NewTemplateDialog({
  open,
  session,
  onClose,
  onExited,
  onCreated,
}: {
  open: boolean;
  session: number;
  onClose: () => void;
  onExited: () => void;
  onCreated: (template: QuotationTemplateDetail) => void;
}) {
  const [create] = useCreateQuotationTemplateMutation();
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
        <NameForm
          key={session}
          title="New template"
          description="It starts with the standard sections and text. You can change everything in the editor."
          submitLabel="Create template"
          pendingLabel="Creating…"
          initialName=""
          withDescription
          onClose={onClose}
          onSubmit={async (name, description) => {
            const created = await create({ name, description }).unwrap();
            toast.success("Template created");
            onClose();
            onCreated(created);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

/** Duplicate: a copy of everything, not the default, named by the person. */
export function DuplicateTemplateDialog({
  open,
  session,
  template,
  onClose,
  onExited,
  onDuplicated,
}: {
  open: boolean;
  session: number;
  template: { id: string; name: string } | null;
  onClose: () => void;
  onExited: () => void;
  onDuplicated: (template: QuotationTemplateDetail) => void;
}) {
  const [duplicate] = useDuplicateQuotationTemplateMutation();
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
        {template ? (
          <NameForm
            key={session}
            title="Duplicate template"
            description={`Makes a copy of “${template.name}” with its text, colours and images. The copy is not the default.`}
            submitLabel="Duplicate"
            pendingLabel="Duplicating…"
            initialName={`Copy of ${template.name}`.slice(0, TEMPLATE_NAME_MAX_LENGTH)}
            withDescription={false}
            onClose={onClose}
            onSubmit={async (name) => {
              const copy = await duplicate({ id: template.id, name }).unwrap();
              toast.success("Template duplicated");
              onClose();
              onDuplicated(copy);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ArchiveBody({
  template,
  onBusy,
  onClose,
  onArchived,
}: {
  template: { id: string; name: string; updatedAt: string };
  onBusy: (busy: boolean) => void;
  onClose: () => void;
  onArchived?: () => void;
}) {
  const [archive, { isLoading }] = useArchiveQuotationTemplateMutation();
  const [error, setError] = useState("");

  async function confirm() {
    if (isLoading) return;
    setError("");
    onBusy(true);
    try {
      await archive({ id: template.id, version: template.updatedAt }).unwrap();
      toast.success(`${template.name} archived`);
      onClose();
      onArchived?.();
    } catch (failure) {
      setError(
        isApiError(failure)
          ? failure.message
          : "Could not archive the template. Try again.",
      );
    } finally {
      onBusy(false);
    }
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Archive this template?</AlertDialogTitle>
        <AlertDialogDescription>
          “{template.name}” can&apos;t be chosen for new quotations. Quotations
          already made keep their content. You can unarchive it later.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <div aria-live="polite">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </div>
      <AlertDialogFooter>
        <AlertDialogCancel disabled={isLoading}>Cancel</AlertDialogCancel>
        <Button
          type="button"
          variant="destructive"
          disabled={isLoading}
          onClick={() => void confirm()}
        >
          {isLoading ? "Archiving…" : "Archive"}
        </Button>
      </AlertDialogFooter>
    </>
  );
}

/** Archive confirmation. Stays mounted and is driven by `open`; keep `template` set until `onExited`. */
export function ArchiveTemplateDialog({
  open,
  session,
  template,
  onClose,
  onExited,
  onArchived,
}: {
  open: boolean;
  session: number;
  template: { id: string; name: string; updatedAt: string } | null;
  onClose: () => void;
  onExited: () => void;
  onArchived?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onExited();
      }}
    >
      <AlertDialogContent>
        {template ? (
          <ArchiveBody
            key={session}
            template={template}
            onBusy={setBusy}
            onClose={onClose}
            onArchived={onArchived}
          />
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
}
