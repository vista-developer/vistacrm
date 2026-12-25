"use client";

import { useId, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PhoneInput } from "@/components/common/PhoneInput";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useGetLegalEntityQuery } from "@/store/api/legalApi";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SUBJECT = "Request to delete my personal data";

type Draft = {
  fullName: string;
  email: string;
  phone: string;
  company: string;
  details: string;
  understood: boolean;
};
type Errors = Partial<Record<"fullName" | "email" | "understood", string>>;

const EMPTY: Draft = {
  fullName: "",
  email: "",
  phone: "",
  company: "",
  details: "",
  understood: false,
};

/** The one text both buttons use, so what you copy is what the email holds. */
function requestText(draft: Draft): string {
  const lines = [
    "Hello,",
    "",
    "I ask you to delete the personal data you hold about me.",
    "",
    "Details to help you find my data:",
    `- Full name: ${draft.fullName.trim()}`,
    `- Email: ${draft.email.trim()}`,
  ];
  if (draft.phone.trim()) lines.push(`- Phone: ${draft.phone.trim()}`);
  if (draft.company.trim()) lines.push(`- Company: ${draft.company.trim()}`);
  if (draft.details.trim()) lines.push("", draft.details.trim());
  lines.push(
    "",
    "I understand that records the law requires you to keep, such as tax invoices, are kept for the required period.",
    "",
    "Thank you,",
    draft.fullName.trim(),
  );
  return lines.join("\n");
}

/**
 * "Delete my data": prepares an email to the firm's privacy contact (a `mailto:` link) or copies
 * the text. Nothing is sent to the server and nothing is stored (plan 28 Q23).
 */
export function DataDeletionRequest() {
  const uid = useId();
  const { data } = useGetLegalEntityQuery();
  const to = data?.privacyEmail ?? data?.email ?? null;
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});

  function change<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    if (key in errors) setErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  /** The errors found, or null when the request can go. */
  function check(): Errors | null {
    const found: Errors = {};
    if (draft.fullName.trim().length < 2) found.fullName = "Enter your full name";
    if (!EMAIL_PATTERN.test(draft.email.trim()))
      found.email = "Enter a valid email address";
    if (!draft.understood) found.understood = "Tick this box to continue";
    setErrors(found);
    return Object.keys(found).length > 0 ? found : null;
  }

  function onPrepare(event: FormEvent) {
    event.preventDefault();
    if (check() || !to) return;
    window.location.href = `mailto:${to}?subject=${encodeURIComponent(SUBJECT)}&body=${encodeURIComponent(requestText(draft))}`;
  }

  async function onCopy() {
    if (check()) return;
    try {
      await navigator.clipboard.writeText(`Subject: ${SUBJECT}\n\n${requestText(draft)}`);
      toast.success("Copied");
    } catch {
      toast.error("Could not copy. Select the details and copy them yourself.");
    }
  }

  const errorText = (key: keyof Errors) =>
    errors[key] ? (
      <p
        id={`${uid}-${key}-error`}
        role="alert"
        className="text-sm text-destructive"
      >
        {errors[key]}
      </p>
    ) : null;
  const invalid = (key: keyof Errors) =>
    errors[key]
      ? { "aria-invalid": true as const, "aria-describedby": `${uid}-${key}-error` }
      : {};

  return (
    <section
      aria-labelledby={`${uid}-title`}
      className="grid gap-4 rounded-2xl bg-muted/40 p-4 sm:p-6 print:hidden"
    >
      <div className="grid gap-1">
        <h2 id={`${uid}-title`} className="text-xl font-semibold tracking-tight">
          Ask us to delete your data
        </h2>
        <p className="text-sm text-muted-foreground">
          This prepares an email to us. Nothing is sent from this page, and we
          do not store what you type here.
        </p>
      </div>

      <form onSubmit={onPrepare} noValidate className="grid gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-fullName`}>Full name</Label>
          <Input
            id={`${uid}-fullName`}
            autoComplete="name"
            maxLength={200}
            value={draft.fullName}
            {...invalid("fullName")}
            onChange={(e) => change("fullName", e.target.value)}
          />
          {errorText("fullName")}
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-email`}>Email</Label>
          <Input
            id={`${uid}-email`}
            type="email"
            autoComplete="email"
            maxLength={254}
            value={draft.email}
            {...invalid("email")}
            onChange={(e) => change("email", e.target.value)}
          />
          {errorText("email")}
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-phone`}>Phone</Label>
          <PhoneInput
            id={`${uid}-phone`}
            value={draft.phone}
            onChange={(value) => change("phone", value)}
          />
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-company`}>Company (optional)</Label>
          <Input
            id={`${uid}-company`}
            autoComplete="organization"
            maxLength={200}
            value={draft.company}
            onChange={(e) => change("company", e.target.value)}
          />
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-details`}>
            Anything that helps us find your details
          </Label>
          <Textarea
            id={`${uid}-details`}
            rows={4}
            maxLength={2000}
            placeholder="For example where you dealt with us, and roughly when."
            value={draft.details}
            onChange={(e) => change("details", e.target.value)}
          />
        </div>

        <div className="grid gap-1.5">
          <div className="flex items-start gap-3">
            <Checkbox
              id={`${uid}-understood`}
              checked={draft.understood}
              aria-invalid={errors.understood ? true : undefined}
              aria-describedby={
                errors.understood ? `${uid}-understood-error` : undefined
              }
              onCheckedChange={(checked) => change("understood", checked === true)}
            />
            <Label
              htmlFor={`${uid}-understood`}
              className="text-sm leading-6 font-normal"
            >
              I understand that records the law requires us to keep, such as
              tax invoices, are kept for the required period.
            </Label>
          </div>
          {errorText("understood")}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" className="max-md:h-11" disabled={!to}>
            Prepare email
          </Button>
          <Button
            type="button"
            variant="outline"
            className="max-md:h-11"
            onClick={() => void onCopy()}
          >
            Copy text
          </Button>
        </div>
        {!to ? (
          <p role="status" className="text-sm text-muted-foreground">
            The contact email is not set yet. You can still copy the text and
            send it to us yourself.
          </p>
        ) : null}
      </form>
    </section>
  );
}
