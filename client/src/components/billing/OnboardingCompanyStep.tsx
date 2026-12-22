"use client";

import Link from "next/link";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldError } from "@/components/ui/field";
import { Detail, NotSet } from "@/components/common/DetailFields";
import { countryName } from "@/lib/countries";
import type { OnboardingStart } from "@/types";

function address(c: OnboardingStart["company"]): string | null {
  const parts = [
    c.addressLine1,
    c.addressLine2,
    c.city,
    c.region,
    c.postalCode,
    countryName(c.country),
  ]
    .map((p) => p?.trim())
    .filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

/** Step 1: the company read-only, and who gets the bills. */
export function OnboardingCompanyStep({
  start,
  contactIds,
  onToggle,
  error,
  disabled,
}: {
  start: OnboardingStart;
  contactIds: string[];
  onToggle: (id: string, checked: boolean) => void;
  error?: string;
  disabled?: boolean;
}) {
  const { company, contacts } = start;
  const full = address(company);
  return (
    <div className="grid gap-6">
      <section aria-label="Company" className="grid gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-semibold wrap-anywhere">
            {company.name}
          </h3>
          {company.canEdit ? (
            <Link
              href={`/companies/${company.id}`}
              target="_blank"
              rel="noreferrer"
              className="text-sm underline underline-offset-4"
            >
              Edit company
              <span className="sr-only"> (opens in a new tab)</span>
            </Link>
          ) : null}
        </div>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
          <Detail label="TRN">
            {company.trn ? (
              <span className="tabular-nums">{company.trn}</span>
            ) : (
              <NotSet />
            )}
          </Detail>
          <Detail label="Trade licence number">
            {company.tradeLicenseNumber ?? <NotSet />}
          </Detail>
          <Detail label="Phone">
            {company.phone ? (
              <span dir="ltr" className="tabular-nums">
                {company.phone}
              </span>
            ) : (
              <NotSet />
            )}
          </Detail>
          <Detail label="Website">{company.website ?? <NotSet />}</Detail>
          <div className="sm:col-span-2">
            <Detail label="Address">{full ?? <NotSet />}</Detail>
          </div>
        </dl>
      </section>

      <fieldset className="grid gap-2" aria-describedby="onboarding-contacts-error">
        <legend className="text-sm font-medium">Who gets the bills</legend>
        {contacts.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            This company has no contacts you can see. Add a contact with an
            email address to the company first.
          </p>
        ) : (
          <ul className="grid gap-1">
            {contacts.map((contact) => {
              const id = `onboarding-contact-${contact.id}`;
              return (
                <li key={contact.id} className="flex items-start gap-3 py-1.5">
                  <Checkbox
                    id={id}
                    checked={contactIds.includes(contact.id)}
                    disabled={disabled}
                    onCheckedChange={(checked) =>
                      onToggle(contact.id, checked === true)
                    }
                  />
                  <label htmlFor={id} className="grid min-w-0 gap-0.5 text-sm">
                    <span className="font-medium wrap-anywhere">
                      {contact.name}
                    </span>
                    <span className="text-muted-foreground wrap-anywhere">
                      {contact.email ?? "No email"}
                      {contact.isPrimary ? " · Primary" : ""}
                      {contact.quotationRecipient
                        ? " · Quotation sent here"
                        : ""}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        {start.hiddenBillingContacts > 0 ? (
          <p className="text-sm text-muted-foreground">
            {start.hiddenBillingContacts} more billing contact
            {start.hiddenBillingContacts === 1 ? "" : "s"} you cannot see stay
            as they are.
          </p>
        ) : null}
        <Field>
          <div id="onboarding-contacts-error" aria-live="polite">
            {error ? <FieldError role="alert">{error}</FieldError> : null}
          </div>
        </Field>
      </fieldset>
    </div>
  );
}
