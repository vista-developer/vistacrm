"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Pen01Icon } from "@hugeicons/core-free-icons";
import { SignaturePad } from "@/components/public-quotation/SignaturePad";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isApiError } from "@/lib/api-error";
import {
  SIGNATURE_MIN_WIDTH,
  SIGNER_JOB_TITLE_MAX,
  SIGNER_NAME_MAX,
  SIGNER_NAME_MIN,
} from "@/lib/constants";
import { publicErrorMessage } from "@/lib/public-quotation";
import { useAcceptPublicQuotationMutation } from "@/store/api/publicQuotationApi";
import type { PublicSeller } from "@/types";

type FieldKey = "name" | "jobTitle" | "strokes" | "agree";
type Errors = Partial<Record<FieldKey, string>>;

const collapse = (value: string) => value.replace(/\s+/g, " ").trim();

/** True when the drawing is wide enough to count as a signature (the server checks the same). */
function wideEnough(strokes: number[][]): boolean {
  let min = Infinity;
  let max = -Infinity;
  for (const stroke of strokes) {
    for (let i = 0; i < stroke.length; i += 2) {
      min = Math.min(min, stroke[i]);
      max = Math.max(max, stroke[i]);
    }
  }
  return max - min >= SIGNATURE_MIN_WIDTH;
}

/**
 * The customer's step: name, job title, a drawn signature, the statement to tick, and one button.
 * Errors sit by their field. The button is disabled while the request runs, so a double tap sends
 * once. If the quotation was changed meanwhile (already accepted, replaced, expired), the server
 * answers 409 and the page behind this form reloads to show what is true now.
 */
export function AcceptQuotationForm({
  seller,
  statement,
  showsPackages,
  payAfter = false,
  onAccepted,
}: {
  seller: PublicSeller;
  statement: string;
  showsPackages: boolean;
  /** The client gets a proforma invoice with the payment details once the quotation is accepted. */
  payAfter?: boolean;
  onAccepted: () => void;
}) {
  const uid = useId();
  const [accept, { isLoading }] = useAcceptPublicQuotationMutation();
  const [name, setName] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [strokes, setStrokes] = useState<number[][]>([]);
  const [agree, setAgree] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState("");
  const submitting = useRef(false);

  function clearError(key: FieldKey) {
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    setFailure("");
    const cleanName = collapse(name);
    const cleanTitle = collapse(jobTitle);
    const found: Errors = {};
    if (cleanName.length < SIGNER_NAME_MIN) found.name = "Enter your full name";
    if (strokes.length === 0 || !wideEnough(strokes))
      found.strokes = "Draw your signature";
    if (!agree) found.agree = "Tick the box to accept";
    setErrors(found);
    if (Object.keys(found).length > 0) {
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(`[data-accept-field="${uid}"][aria-invalid="true"]`)
          ?.focus(),
      );
      return;
    }
    submitting.current = true;
    try {
      await accept({
        name: cleanName,
        ...(cleanTitle ? { jobTitle: cleanTitle } : {}),
        agree: true,
        strokes,
      }).unwrap();
      onAccepted();
    } catch (error) {
      if (!isApiError(error)) {
        setFailure("Something went wrong. Try again.");
        return;
      }
      const placed: Errors = {};
      for (const [field, messages] of Object.entries(error.fieldErrors ?? {})) {
        if (
          (field === "name" ||
            field === "jobTitle" ||
            field === "strokes" ||
            field === "agree") &&
          messages[0]
        )
          placed[field] = messages[0];
      }
      setErrors(placed);
      if (Object.keys(placed).length === 0) setFailure(publicErrorMessage(error));
    } finally {
      submitting.current = false;
    }
  }

  const fieldProps = (key: FieldKey) =>
    errors[key]
      ? {
          "aria-invalid": true as const,
          "aria-describedby": `${uid}-${key}-error`,
          "data-accept-field": uid,
        }
      : {};
  const errorText = (key: FieldKey) =>
    errors[key] ? (
      <p id={`${uid}-${key}-error`} role="alert" className="text-sm text-destructive">
        {errors[key]}
      </p>
    ) : null;

  const alternative = seller.email
    ? `Can't draw here? Download the PDF, sign it and email it to ${seller.email}.`
    : `Can't draw here? Download the PDF, sign it and send it back to ${seller.name}.`;

  return (
    <form onSubmit={submit} noValidate className="grid gap-5">
      <div className="grid gap-1">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <HugeiconsIcon icon={Pen01Icon} strokeWidth={2} aria-hidden className="size-5" />
          Accept and sign
        </h2>
        <p className="text-sm text-muted-foreground">
          Type your name, sign with your finger or mouse, then tick the box.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-name`}>Full name</Label>
          <Input
            id={`${uid}-name`}
            name="name"
            autoComplete="name"
            autoCapitalize="words"
            value={name}
            maxLength={SIGNER_NAME_MAX}
            disabled={isLoading}
            className="h-11"
            {...fieldProps("name")}
            onChange={(e) => {
              setName(e.target.value);
              clearError("name");
            }}
          />
          {errorText("name")}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-title`}>Job title (optional)</Label>
          <Input
            id={`${uid}-title`}
            name="jobTitle"
            autoComplete="organization-title"
            autoCapitalize="words"
            value={jobTitle}
            maxLength={SIGNER_JOB_TITLE_MAX}
            disabled={isLoading}
            className="h-11"
            {...fieldProps("jobTitle")}
            onChange={(e) => {
              setJobTitle(e.target.value);
              clearError("jobTitle");
            }}
          />
          {errorText("jobTitle")}
        </div>
      </div>

      <div className="grid gap-2">
        <SignaturePad
          label="Your signature"
          disabled={isLoading}
          error={errors.strokes}
          describedBy={`${uid}-alt`}
          onChange={(next) => {
            setStrokes(next);
            clearError("strokes");
          }}
        />
        <p id={`${uid}-alt`} className="text-xs text-muted-foreground">
          {alternative}
        </p>
      </div>

      {showsPackages ? (
        <p className="text-sm text-muted-foreground">
          You are accepting the items and total listed here. For a different
          package, contact us before you accept.
        </p>
      ) : null}

      <div className="grid gap-1.5">
        <div className="flex items-start gap-3">
          <Checkbox
            id={`${uid}-agree`}
            checked={agree}
            disabled={isLoading}
            className="mt-0.5"
            {...fieldProps("agree")}
            onCheckedChange={(on) => {
              setAgree(on);
              clearError("agree");
            }}
          />
          <Label
            htmlFor={`${uid}-agree`}
            className="text-sm leading-relaxed font-normal"
          >
            {statement}
          </Label>
        </div>
        {errorText("agree")}
      </div>

      <div aria-live="polite">
        {failure ? (
          <Alert variant="destructive">
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        ) : null}
      </div>

      {payAfter ? (
        <p className="text-sm text-muted-foreground">
          After you accept, we send you a proforma invoice with the payment
          details.
        </p>
      ) : null}

      <Button type="submit" size="lg" className="w-full sm:w-fit" disabled={isLoading}>
        {isLoading ? "Accepting…" : "Accept and sign"}
      </Button>
    </form>
  );
}
