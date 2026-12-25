"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  EMAIL_SIGNATURE_MAX_LENGTH,
  EMAIL_SIGNATURE_MAX_LINES,
  normalizeSignature,
  signatureStats,
} from "@/lib/email-signature";
import { cn } from "@/lib/utils";

/**
 * Plain-text email signature: editor, counters and a live preview of how it sits under an email.
 * `onSave` gets the cleaned text or null (cleared). The parent keeps `value` (what is saved) and
 * shows the server's message in `error`. `split` puts the preview beside the editor on wide
 * screens; `stacked` always puts it below.
 */
export function EmailSignatureField({
  value,
  senderName,
  onSave,
  saving,
  error,
  layout = "split",
  showSave = true,
  onDraftChange,
}: {
  value: string | null;
  senderName: string;
  onSave?: (next: string | null) => void;
  saving?: boolean;
  error?: string;
  layout?: "split" | "stacked";
  /** False: the parent saves (the admin dialog has one Save). */
  showSave?: boolean;
  onDraftChange?: (draft: string) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState(value ?? "");
  const stats = signatureStats(draft);
  const normalized = normalizeSignature(draft);
  const valid = !stats.tooLong && !stats.tooManyLines;
  const changed = normalized !== value;

  function update(next: string) {
    setDraft(next);
    onDraftChange?.(next);
  }

  return (
    <div className={cn("grid gap-6", layout === "split" && "xl:grid-cols-2")}>
      <div className="grid content-start gap-2">
        <Label htmlFor={`${id}-text`}>Signature</Label>
        <Textarea
          id={`${id}-text`}
          value={draft}
          onChange={(event) => update(event.target.value)}
          rows={6}
          className="min-h-40"
          aria-invalid={valid ? undefined : true}
          aria-describedby={`${id}-help ${id}-count`}
          disabled={saving}
        />
        <p id={`${id}-help`} className="text-xs text-muted-foreground">
          Added under your sign-off in quotation, proforma, tax invoice and
          document emails you send. For example your job title, direct phone and
          office address.
        </p>
        <p
          id={`${id}-count`}
          className={cn(
            "text-xs",
            valid ? "text-muted-foreground" : "text-destructive",
          )}
          role={valid ? undefined : "alert"}
        >
          {stats.characters} / {EMAIL_SIGNATURE_MAX_LENGTH} characters ·{" "}
          {stats.lines} / {EMAIL_SIGNATURE_MAX_LINES} lines
          {stats.tooLong ? ". Keep the signature to 500 characters" : null}
          {stats.tooManyLines ? ". Keep the signature to 8 lines" : null}
        </p>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        {showSave ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              disabled={saving || !changed || !valid}
              onClick={() => onSave?.(normalized)}
            >
              {saving ? "Saving…" : "Save signature"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={saving || draft === ""}
              onClick={() => update("")}
            >
              Clear
            </Button>
          </div>
        ) : null}
      </div>
      <div className="grid content-start gap-2">
        <p className="text-sm font-medium">Preview</p>
        <div className="rounded-xl bg-muted/40 p-4 text-sm">
          <p className="whitespace-pre-line">
            {`Kind regards,\n${senderName}`}
          </p>
          {normalized ? (
            <p className="mt-3 whitespace-pre-line">{normalized}</p>
          ) : (
            <p className="mt-3 text-muted-foreground">No signature yet</p>
          )}
        </div>
      </div>
    </div>
  );
}
