"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, Cancel01Icon } from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { PhoneInput } from "@/components/common/PhoneInput";
import { SettingRow } from "@/components/common/SettingRow";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { isApiError } from "@/lib/api-error";
import {
  COMPANY_ADDRESS_LINES_MAX,
  COMPANY_ADDRESS_LINE_MAX_LENGTH,
  QUOTATION_ADDITIONAL_PHONES_MAX,
} from "@/lib/constants";
import { isValidPhone } from "@/lib/phone";
import { useSaveCompanySettingsMutation } from "@/store/api/settingsApi";
import type { CompanySettings } from "@/types";

type AddressLine = { key: number; text: string };
type PhoneLine = { key: number; text: string };

type Draft = {
  legalName: string;
  addressLines: AddressLine[];
  trn: string;
  phone: string;
  additionalPhones: PhoneLine[];
  email: string;
  website: string;
  vatRate: string;
};
type FieldKey =
  | "legalName"
  | "addressLines"
  | "trn"
  | "phone"
  | "additionalPhones"
  | "email"
  | "website"
  | "vatRate";
type Errors = Partial<Record<FieldKey, string>>;

const VAT_PATTERN = /^\d{1,3}(\.\d{1,2})?$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function toDraft(settings: CompanySettings): Draft {
  const lines = settings.addressLines.length > 0 ? settings.addressLines : [""];
  return {
    legalName: settings.legalName,
    addressLines: lines.map((text, key) => ({ key, text })),
    trn: settings.trn ?? "",
    phone: settings.phone ?? "",
    additionalPhones: settings.additionalPhones.map((text, key) => ({ key, text })),
    email: settings.email ?? "",
    website: settings.website ?? "",
    vatRate: settings.vatRate,
  };
}

const cleanTrn = (value: string) => value.replace(/[\s-]/g, "");
const cleanLines = (lines: AddressLine[]) =>
  lines.map((l) => l.text.trim()).filter(Boolean);
const cleanPhones = (lines: PhoneLine[]) =>
  lines.map((l) => l.text.trim()).filter(Boolean);

/** What would be saved, as text, so "changed" is a comparison of two of them. */
function signature(draft: Draft): string {
  return JSON.stringify([
    draft.legalName.trim(),
    cleanLines(draft.addressLines),
    cleanTrn(draft.trn),
    draft.phone.trim(),
    cleanPhones(draft.additionalPhones),
    draft.email.trim(),
    draft.website.trim(),
    draft.vatRate.trim(),
  ]);
}

/**
 * Settings > Company: the firm's details printed at the top of quotations, and the VAT rate. The
 * logo is its own row above (`CompanyLogoField`) and saves on its own. Save is off until
 * something changed; a save that meets someone else's change (409) asks for a reload first.
 */
export function CompanySettingsForm({
  settings,
  onReload,
}: {
  settings: CompanySettings;
  onReload: () => void;
}) {
  const uid = useId();
  const [save, { isLoading }] = useSaveCompanySettingsMutation();
  const [base] = useState(() => toDraft(settings));
  const [draft, setDraft] = useState<Draft>(base);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<{ message: string; stale: boolean } | null>(
    null,
  );
  const [checking, setChecking] = useState(false);
  const nextKey = useRef(base.addressLines.length);
  const nextPhoneKey = useRef(base.additionalPhones.length);
  const submitting = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  const dirty = signature(draft) !== signature(base);
  const pending = isLoading || checking;

  function change<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) =>
      prev[key as FieldKey] ? { ...prev, [key]: undefined } : prev,
    );
  }

  function changeLine(key: number, text: string) {
    change(
      "addressLines",
      draft.addressLines.map((line) => (line.key === key ? { ...line, text } : line)),
    );
  }

  function addLine() {
    if (draft.addressLines.length >= COMPANY_ADDRESS_LINES_MAX) return;
    const key = nextKey.current++;
    change("addressLines", [...draft.addressLines, { key, text: "" }]);
    requestAnimationFrame(() =>
      document.getElementById(`${uid}-address-${key}`)?.focus(),
    );
  }

  function removeLine(key: number) {
    const rest = draft.addressLines.filter((line) => line.key !== key);
    change("addressLines", rest.length > 0 ? rest : [{ key: nextKey.current++, text: "" }]);
  }

  function addPhone() {
    if (draft.additionalPhones.length >= QUOTATION_ADDITIONAL_PHONES_MAX) return;
    const key = nextPhoneKey.current++;
    change("additionalPhones", [...draft.additionalPhones, { key, text: "" }]);
  }

  function changePhone(key: number, text: string) {
    change(
      "additionalPhones",
      draft.additionalPhones.map((line) => (line.key === key ? { ...line, text } : line)),
    );
  }

  function removePhone(key: number) {
    change(
      "additionalPhones",
      draft.additionalPhones.filter((line) => line.key !== key),
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || !dirty) return;
    submitting.current = true;
    setFailure(null);
    setChecking(true);
    try {
      const found: Errors = {};
      const name = draft.legalName.trim();
      if (name.length < 2) found.legalName = "Enter the company's legal name";
      if (
        cleanLines(draft.addressLines).some(
          (line) => line.length > COMPANY_ADDRESS_LINE_MAX_LENGTH,
        )
      ) {
        found.addressLines = `Each line can have ${COMPANY_ADDRESS_LINE_MAX_LENGTH} characters or fewer`;
      }
      const trn = cleanTrn(draft.trn);
      if (trn && !/^\d{15}$/.test(trn)) found.trn = "TRN must be 15 digits";
      const email = draft.email.trim();
      if (email && (!EMAIL_PATTERN.test(email) || email.length > 254))
        found.email = "Enter a valid email address";
      if (draft.website.trim().length > 200)
        found.website = "Use 200 characters or fewer";
      const vat = draft.vatRate.trim();
      if (!VAT_PATTERN.test(vat) || Number(vat) > 100)
        found.vatRate = "Enter a rate from 0 to 100, like 5 or 7.5";
      const phone = draft.phone.trim();
      if (phone && (await isValidPhone(phone)) === false)
        found.phone = "Enter a valid phone number";
      for (const line of draft.additionalPhones) {
        const text = line.text.trim();
        if (text && (await isValidPhone(text)) === false) {
          found.additionalPhones = "Enter valid phone numbers";
          break;
        }
      }
      setErrors(found);
      if (Object.keys(found).length > 0) {
        requestAnimationFrame(() =>
          formRef.current
            ?.querySelector<HTMLElement>('[aria-invalid="true"]')
            ?.focus(),
        );
        return;
      }
      await save({
        legalName: name,
        addressLines: cleanLines(draft.addressLines),
        trn: trn || null,
        phone: phone || null,
        additionalPhones: cleanPhones(draft.additionalPhones),
        email: email || null,
        website: draft.website.trim() || null,
        vatRate: vat,
        updatedAt: settings.updatedAt,
      }).unwrap();
      toast.success("Company details saved");
    } catch (error) {
      if (!isApiError(error)) {
        setFailure({ message: "Could not save. Try again.", stale: false });
        return;
      }
      const placed: Errors = {};
      for (const [name, messages] of Object.entries(error.fieldErrors ?? {})) {
        if (messages[0] && name in draft) placed[name as FieldKey] = messages[0];
      }
      setErrors(placed);
      setFailure(
        Object.keys(placed).length > 0
          ? null
          : { message: error.message, stale: error.status === 409 },
      );
    } finally {
      submitting.current = false;
      setChecking(false);
    }
  }

  const errorText = (key: FieldKey) =>
    errors[key] ? (
      <p id={`${uid}-${key}-error`} role="alert" className="text-sm text-destructive">
        {errors[key]}
      </p>
    ) : null;
  const invalid = (key: FieldKey) =>
    errors[key]
      ? { "aria-invalid": true as const, "aria-describedby": `${uid}-${key}-error` }
      : {};

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div className="divide-y">
        <SettingRow
          id={`${uid}-details`}
          title="Company details"
          hint="Printed at the top of quotations."
        >
          <div className="grid max-w-xl gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor={`${uid}-legalName`}>Legal name</Label>
              <Input
                id={`${uid}-legalName`}
                value={draft.legalName}
                maxLength={200}
                disabled={pending}
                {...invalid("legalName")}
                onChange={(e) => change("legalName", e.target.value)}
              />
              {errorText("legalName")}
            </div>

            <fieldset className="grid gap-1.5" aria-describedby={`${uid}-addressLines-error`}>
              <legend className="mb-1.5 text-sm leading-none font-medium">
                Address
              </legend>
              {draft.addressLines.map((line, index) => (
                <div key={line.key} className="flex items-center gap-1">
                  <Input
                    id={`${uid}-address-${line.key}`}
                    aria-label={`Address line ${index + 1}`}
                    value={line.text}
                    maxLength={COMPANY_ADDRESS_LINE_MAX_LENGTH}
                    disabled={pending}
                    aria-invalid={errors.addressLines ? true : undefined}
                    onChange={(e) => changeLine(line.key, e.target.value)}
                  />
                  {draft.addressLines.length > 1 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove address line ${index + 1}`}
                      disabled={pending}
                      onClick={() => removeLine(line.key)}
                    >
                      <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
                    </Button>
                  ) : null}
                </div>
              ))}
              {errors.addressLines ? (
                <p
                  id={`${uid}-addressLines-error`}
                  role="alert"
                  className="text-sm text-destructive"
                >
                  {errors.addressLines}
                </p>
              ) : null}
              {draft.addressLines.length < COMPANY_ADDRESS_LINES_MAX ? (
                <div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={pending}
                    onClick={addLine}
                  >
                    <HugeiconsIcon
                      icon={Add01Icon}
                      strokeWidth={2}
                      data-icon="inline-start"
                    />
                    Add line
                  </Button>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Up to {COMPANY_ADDRESS_LINES_MAX} lines.
                </p>
              )}
            </fieldset>

            <div className="grid gap-1.5">
              <Label htmlFor={`${uid}-trn`}>TRN</Label>
              <Input
                id={`${uid}-trn`}
                inputMode="numeric"
                value={draft.trn}
                disabled={pending}
                className="tabular-nums"
                {...invalid("trn")}
                onChange={(e) => change("trn", e.target.value)}
              />
              {errorText("trn")}
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor={`${uid}-phone`}>Phone</Label>
              <PhoneInput
                id={`${uid}-phone`}
                value={draft.phone}
                disabled={pending}
                invalid={Boolean(errors.phone)}
                describedBy={errors.phone ? `${uid}-phone-error` : undefined}
                onChange={(value) => change("phone", value)}
              />
              {errorText("phone")}
            </div>

            <fieldset
              className="grid gap-1.5"
              aria-describedby={`${uid}-additionalPhones-hint ${uid}-additionalPhones-error`}
            >
              <legend className="mb-1.5 text-sm leading-none font-medium">
                Other phone numbers
              </legend>
              {draft.additionalPhones.map((line, index) => (
                <div key={line.key} className="flex items-end gap-1">
                  <div className="grid min-w-0 flex-1 gap-1.5">
                    <Label
                      htmlFor={`${uid}-phone-extra-${line.key}`}
                      className="text-xs text-muted-foreground"
                    >
                      Other phone number {index + 1}
                    </Label>
                    <PhoneInput
                      id={`${uid}-phone-extra-${line.key}`}
                      value={line.text}
                      disabled={pending}
                      invalid={Boolean(errors.additionalPhones)}
                      describedBy={
                        errors.additionalPhones ? `${uid}-additionalPhones-error` : undefined
                      }
                      onChange={(value) => changePhone(line.key, value)}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove other phone number ${index + 1}`}
                    disabled={pending}
                    onClick={() => removePhone(line.key)}
                  >
                    <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
                  </Button>
                </div>
              ))}
              <p
                id={`${uid}-additionalPhones-hint`}
                className="text-xs text-muted-foreground"
              >
                Printed in the quotation footer. Up to {QUOTATION_ADDITIONAL_PHONES_MAX}.
              </p>
              {errors.additionalPhones ? (
                <p
                  id={`${uid}-additionalPhones-error`}
                  role="alert"
                  className="text-sm text-destructive"
                >
                  {errors.additionalPhones}
                </p>
              ) : null}
              {draft.additionalPhones.length < QUOTATION_ADDITIONAL_PHONES_MAX ? (
                <div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={pending}
                    onClick={addPhone}
                  >
                    <HugeiconsIcon
                      icon={Add01Icon}
                      strokeWidth={2}
                      data-icon="inline-start"
                    />
                    Add number
                  </Button>
                </div>
              ) : null}
            </fieldset>

            <div className="grid gap-1.5">
              <Label htmlFor={`${uid}-email`}>Email</Label>
              <Input
                id={`${uid}-email`}
                type="email"
                value={draft.email}
                maxLength={254}
                disabled={pending}
                {...invalid("email")}
                onChange={(e) => change("email", e.target.value)}
              />
              {errorText("email")}
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor={`${uid}-website`}>Website</Label>
              <Input
                id={`${uid}-website`}
                value={draft.website}
                maxLength={200}
                disabled={pending}
                {...invalid("website")}
                onChange={(e) => change("website", e.target.value)}
              />
              {errorText("website")}
            </div>
          </div>
        </SettingRow>

        <SettingRow
          id={`${uid}-vat`}
          title="VAT"
          hint="Used for new quotations and deal values. Sent quotations keep the rate they were sent with."
        >
          <div className="grid max-w-xs gap-1.5">
            <Label htmlFor={`${uid}-vatRate`}>VAT rate</Label>
            <InputGroup>
              <InputGroupInput
                id={`${uid}-vatRate`}
                inputMode="decimal"
                value={draft.vatRate}
                disabled={pending}
                className="tabular-nums"
                {...invalid("vatRate")}
                onChange={(e) => change("vatRate", e.target.value)}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupText>%</InputGroupText>
              </InputGroupAddon>
            </InputGroup>
            {errorText("vatRate")}
          </div>
        </SettingRow>
      </div>

      <div aria-live="polite">
        {failure ? (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-wrap items-center gap-3">
              {failure.message}
              {failure.stale ? (
                <Button type="button" size="sm" variant="secondary" onClick={onReload}>
                  Reload
                </Button>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={pending || !dirty}
          onClick={() => {
            setDraft(base);
            setErrors({});
            setFailure(null);
          }}
        >
          Discard
        </Button>
        <Button type="submit" disabled={pending || !dirty}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
