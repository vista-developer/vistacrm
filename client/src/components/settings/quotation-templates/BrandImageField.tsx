"use client";

import { useId, useRef, useState, type ChangeEvent } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Upload01Icon } from "@hugeicons/core-free-icons";
import { BrandImageLibraryDialog } from "@/components/settings/quotation-templates/BrandImageLibraryDialog";
import { BrandImageThumb } from "@/components/settings/quotation-templates/BrandImageThumb";
import { Button } from "@/components/ui/button";
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress";
import { useBrandImageUpload } from "@/hooks/useBrandImageUpload";
import { SLOT_INFO, imageSizeText } from "@/lib/brand-images";
import type { BrandImageRef, TemplateImageSlot } from "@/types";

/**
 * One image slot of a template: a fixed preview box (or "No image"), the kind's limit, and Upload,
 * Choose from library and Remove. Remove only clears the slot; the image stays in the library.
 * The slot is part of the template form and is saved with its Save.
 */
export function BrandImageField({
  slot,
  value,
  onChange,
  error,
  disabled,
}: {
  slot: TemplateImageSlot;
  value: BrandImageRef | null;
  onChange: (next: BrandImageRef | null) => void;
  error?: string;
  disabled?: boolean;
}) {
  const info = SLOT_INFO[slot];
  const uid = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const { upload, uploading, percent, error: uploadError, clearError } =
    useBrandImageUpload(info.kind);
  const busy = Boolean(disabled) || uploading;
  const problem = uploadError || error;

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const image = await upload(file);
    if (image) onChange(image);
  }

  return (
    <div role="group" aria-labelledby={`${uid}-label`} className="grid content-start gap-2">
      <div>
        <p id={`${uid}-label`} className="text-sm font-medium">
          {info.label}
        </p>
        <p className="text-xs text-muted-foreground">{info.where}</p>
      </div>
      {value ? (
        <BrandImageThumb
          id={value.id}
          alt={`${info.label}: ${value.name}`}
          className="h-28 w-full max-w-60"
        />
      ) : (
        <div className="flex h-28 w-full max-w-60 items-center justify-center rounded-md border bg-muted/40">
          <span className="text-sm text-muted-foreground">No image</span>
        </div>
      )}
      {value ? (
        <p className="truncate text-xs text-muted-foreground tabular-nums">
          {value.name} · {imageSizeText(value)}
        </p>
      ) : null}
      <p id={`${uid}-hint`} className="text-xs text-muted-foreground">
        {info.hint}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => void choose(event)}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          aria-describedby={`${uid}-hint`}
          onClick={() => {
            clearError();
            inputRef.current?.click();
          }}
        >
          <HugeiconsIcon
            icon={Upload01Icon}
            strokeWidth={2}
            data-icon="inline-start"
          />
          {`Upload ${info.label.toLowerCase()}`}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => setLibraryOpen(true)}
        >
          Choose from library
        </Button>
        {value ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-destructive"
            disabled={busy}
            aria-label={`Remove the ${info.label.toLowerCase()} from this template`}
            onClick={() => onChange(null)}
          >
            Remove
          </Button>
        ) : null}
      </div>
      {uploading ? (
        <Progress value={percent} className="max-w-xs">
          <ProgressLabel>Uploading</ProgressLabel>
          <ProgressValue />
        </Progress>
      ) : null}
      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : null}
      <BrandImageLibraryDialog
        kind={info.kind}
        open={libraryOpen}
        currentId={value?.id ?? null}
        onClose={() => setLibraryOpen(false)}
        onChoose={(image) => onChange(image)}
      />
    </div>
  );
}
