"use client";

import { VatSplitLine } from "@/components/catalog/VatSplitLine";
import { DatePicker } from "@/components/common/DatePicker";
import { Detail } from "@/components/common/DetailFields";
import { MoneyValue } from "@/components/common/MoneyValue";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { BILLING_INTERVAL_LABEL } from "@/lib/deals";
import {
  dayAfter,
  differentAmountText,
  firstPeriodEnd,
  shortDay,
} from "@/lib/engagements";
import type { Figures } from "@/components/billing/onboarding-state";
import type { OnboardingStart } from "@/types";

/** The sentence about the first proforma (plan 21, 5.5). */
export function FirstProformaNote({
  firstPayment,
}: {
  firstPayment: OnboardingStart["firstPayment"] | undefined;
}) {
  if (!firstPayment) return null;
  const { proforma, received } = firstPayment;
  return (
    <div className="grid gap-2">
      <p className="text-sm text-muted-foreground">
        {proforma
          ? proforma.joins
            ? `Proforma ${proforma.number} will bill this period.`
            : null
          : "No proforma yet. Create one from the deal."}
      </p>
      {proforma && !proforma.joins ? (
        <Alert>
          <AlertDescription>
            {differentAmountText(proforma.number)}
          </AlertDescription>
        </Alert>
      ) : null}
      {received ? (
        <Alert>
          <AlertDescription>
            {received.on
              ? `First payment received on ${shortDay(received.on)}. `
              : "First payment received. "}
            It will be recorded on this period when billing is switched on.
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}

/** Step 2: price and VAT shown from the quotation; only the dates are asked. */
export function OnboardingBillingStep({
  figures,
  firstPayment,
  range,
  startDate,
  endDate,
  onStartDate,
  onEndDate,
  startError,
  endError,
  disabled,
}: {
  figures: Figures;
  firstPayment: OnboardingStart["firstPayment"] | undefined;
  range: OnboardingStart["startDateRange"];
  startDate: string;
  endDate: string;
  onStartDate: (value: string) => void;
  onEndDate: (value: string) => void;
  startError?: string;
  endError?: string;
  disabled?: boolean;
}) {
  const recurring = figures.billingInterval !== "ONE_TIME";
  const periodEnd = firstPeriodEnd(startDate, figures.billingInterval);
  const endMin = periodEnd ?? dayAfter(startDate) ?? undefined;
  return (
    <div className="grid gap-6">
      <section aria-label="From the quotation" className="grid gap-3">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
          <Detail label="Billing">
            {BILLING_INTERVAL_LABEL[figures.billingInterval]}
          </Detail>
          <Detail label="Price">
            <MoneyValue
              amount={figures.total}
              currency={figures.currency}
              interval={figures.billingInterval}
              vatMode="INCLUDED"
            />
          </Detail>
        </dl>
        <VatSplitLine
          live={false}
          split={{
            net: figures.netAmount,
            vat: figures.vatAmount,
            total: figures.total,
          }}
          rate={figures.vatRate}
          currency={figures.currency}
        />
        {figures.quotationLabel ? (
          <p className="text-xs text-muted-foreground">
            From quotation {figures.quotationLabel}
            {figures.acceptedOn ? `, accepted ${figures.acceptedOn}` : ""}. The
            price and VAT cannot be changed here.
          </p>
        ) : null}
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field className="gap-1.5">
          <FieldLabel htmlFor="onboarding-start">Starts on</FieldLabel>
          <DatePicker
            id="onboarding-start"
            label="Starts on"
            value={startDate}
            onChange={onStartDate}
            min={range.min}
            max={range.max}
            required
            disabled={disabled}
            invalid={Boolean(startError)}
            describedBy={startError ? "onboarding-start-error" : undefined}
          />
          {startError ? (
            <FieldError id="onboarding-start-error" role="alert">
              {startError}
            </FieldError>
          ) : null}
        </Field>
        {recurring ? (
          <Field className="gap-1.5">
            <FieldLabel htmlFor="onboarding-end">
              Ends on (optional)
            </FieldLabel>
            <DatePicker
              id="onboarding-end"
              label="Ends on"
              value={endDate}
              onChange={onEndDate}
              min={endMin}
              disabled={disabled}
              invalid={Boolean(endError)}
              describedBy={endError ? "onboarding-end-error" : undefined}
            />
            {endError ? (
              <FieldError id="onboarding-end-error" role="alert">
                {endError}
              </FieldError>
            ) : null}
          </Field>
        ) : null}
      </div>

      <section aria-label="First period" className="grid gap-2">
        <p className="text-sm font-medium" aria-live="polite">
          {startDate
            ? `First period: ${shortDay(startDate)}${
                periodEnd ? ` – ${shortDay(periodEnd)}` : " (one-time)"
              }, due ${shortDay(startDate)}`
            : "Choose a start date to see the first period."}
        </p>
        <FirstProformaNote firstPayment={firstPayment} />
      </section>
    </div>
  );
}
