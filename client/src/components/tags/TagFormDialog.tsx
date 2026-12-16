"use client";

import { useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TagBadge } from "@/components/common/TagBadge";
import {
  useCreateTagMutation,
  useUpdateTagMutation,
} from "@/store/api/tagsApi";
import { isApiError } from "@/lib/api-error";
import { TAG_NAME_MAX_LENGTH } from "@/lib/constants";
import { applyApiError } from "@/lib/form-errors";
import { TAG_COLORS } from "@/lib/tag-colors";
import type { ManagedTag, TagColor } from "@/types";

const NO_COLOR = "none";

const tagSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter a name")
    .max(
      TAG_NAME_MAX_LENGTH,
      `Name must be ${TAG_NAME_MAX_LENGTH} characters or fewer`,
    ),
  color: z.string(),
});

type TagValues = z.infer<typeof tagSchema>;

const COLOR_ITEMS = [
  { value: NO_COLOR, label: "No colour" },
  ...TAG_COLORS.map((c) => ({ value: c.key, label: c.label })),
];

function colorOf(value: string): TagColor | null {
  return TAG_COLORS.find((c) => c.key === value)?.key ?? null;
}

function ColorOption({ value }: { value: string }) {
  const label = COLOR_ITEMS.find((c) => c.value === value)?.label ?? "No colour";
  return (
    <TagBadge tag={{ name: label, color: colorOf(value) }} />
  );
}

/**
 * Add (no `tag`) or edit a tag's name and colour. Stays mounted and is driven by `open`; the form
 * inside is keyed by `session`. It cannot be dismissed while saving.
 */
export function TagFormDialog({
  open,
  session,
  tag,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  tag: ManagedTag | null;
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
        <TagForm
          key={session}
          tag={tag}
          onClose={onClose}
          onBusyChange={setBusy}
        />
      </DialogContent>
    </Dialog>
  );
}

function TagForm({
  tag,
  onClose,
  onBusyChange,
}: {
  tag: ManagedTag | null;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [createTag] = useCreateTagMutation();
  const [updateTag] = useUpdateTagMutation();
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<TagValues>({
    resolver: zodResolver(tagSchema),
    defaultValues: { name: tag?.name ?? "", color: tag?.color ?? NO_COLOR },
  });

  function setBusyState(next: boolean) {
    setSaving(next);
    onBusyChange(next);
  }

  async function onSubmit(values: TagValues) {
    if (submitting.current) return;
    submitting.current = true;
    setBusyState(true);
    setFormError(null);
    try {
      const color = colorOf(values.color);
      if (tag) {
        // Send only what changed, so two admins do not overwrite each other's other field.
        const body: { name?: string; color?: TagColor | null } = {};
        if (values.name !== tag.name) body.name = values.name;
        if (color !== tag.color) body.color = color;
        if (Object.keys(body).length === 0) {
          onClose();
          return;
        }
        await updateTag({ id: tag.id, ...body }).unwrap();
        toast.success("Tag updated");
      } else {
        await createTag({ name: values.name, color: color ?? undefined }).unwrap();
        toast.success("Tag added");
      }
      onClose();
    } catch (err) {
      if (isApiError(err) && err.status === 404) {
        toast.error("This tag no longer exists.");
        onClose();
        return;
      }
      const nameTaken =
        isApiError(err) && err.status === 409 && /name/i.test(err.message);
      applyApiError<TagValues>(
        nameTaken
          ? {
              ...err,
              message: `${err.message}.${tag?.actions.merge ? " Use Merge to combine them." : ""}`,
            }
          : err,
        {
          setError,
          setFormError,
          fields: ["name", "color"],
          fieldFor: () => (nameTaken ? "name" : null),
        },
      );
    } finally {
      submitting.current = false;
      setBusyState(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{tag ? "Edit tag" : "Add tag"}</DialogTitle>
        <DialogDescription>
          Changes show at once on every company, contact, lead and deal that uses the tag.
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
            <FieldLabel htmlFor="tag-name">Name</FieldLabel>
            <Input
              id="tag-name"
              autoComplete="off"
              maxLength={TAG_NAME_MAX_LENGTH}
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? "tag-name-error" : undefined}
              {...register("name")}
            />
            {errors.name ? (
              <FieldError id="tag-name-error" role="alert">
                {errors.name.message}
              </FieldError>
            ) : null}
          </Field>
          <Field data-invalid={errors.color ? true : undefined}>
            <FieldLabel htmlFor="tag-color">Colour</FieldLabel>
            <Controller
              control={control}
              name="color"
              render={({ field }) => (
                <Select
                  value={field.value}
                  items={COLOR_ITEMS}
                  onValueChange={(next) => {
                    if (typeof next === "string") field.onChange(next);
                  }}
                >
                  <SelectTrigger id="tag-color" className="w-full">
                    <SelectValue>
                      {(value: unknown) => (
                        <ColorOption
                          value={typeof value === "string" ? value : NO_COLOR}
                        />
                      )}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {COLOR_ITEMS.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        <ColorOption value={item.value} />
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.color ? (
              <FieldError role="alert">{errors.color.message}</FieldError>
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
            {saving ? "Saving…" : tag ? "Save changes" : "Add tag"}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
