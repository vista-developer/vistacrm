"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { SIGNED_COPY_ACCEPT } from "@/lib/attachments";

/**
 * A file picker for the signed paper copy: PDF, JPG or PNG up to 10 MB. The parent checks the file
 * (`checkSignedCopy`) and shows the error here, next to the field. While it uploads, the progress
 * bar shows how far it has got.
 */
export function SignedCopyField({
  label,
  hint,
  error,
  disabled,
  uploadPercent,
  onPick,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  disabled?: boolean;
  /** A number while an upload runs, otherwise null. */
  uploadPercent: number | null;
  onPick: (file: File | null) => void;
}) {
  const uid = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={`${uid}-file`}>{label}</Label>
      <Input
        id={`${uid}-file`}
        type="file"
        accept={SIGNED_COPY_ACCEPT}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${uid}-error` : `${uid}-hint`}
        onChange={(e) => onPick(e.target.files?.[0] ?? null)}
      />
      {uploadPercent !== null ? (
        <Progress value={uploadPercent} aria-label="Upload progress" />
      ) : null}
      {error ? (
        <p id={`${uid}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : (
        <p id={`${uid}-hint`} className="text-xs text-muted-foreground">
          {hint ?? "PDF, JPG or PNG, up to 10 MB."}
        </p>
      )}
    </div>
  );
}
