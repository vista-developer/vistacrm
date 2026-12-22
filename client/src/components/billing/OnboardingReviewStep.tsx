"use client";

import { Button } from "@/components/ui/button";
import { MoneyValue } from "@/components/common/MoneyValue";
import {
  FirstProformaNote,
} from "@/components/billing/OnboardingBillingStep";
import type {
  Figures,
  StepIndex,
  WizardValues,
} from "@/components/billing/onboarding-state";
import { BILLING_INTERVAL_LABEL } from "@/lib/deals";
import { firstPeriodEnd, shortDay } from "@/lib/engagements";
import type { OnboardingStart } from "@/types";

function Block({
  title,
  onChange,
  children,
}: {
  title: string;
  onChange: () => void;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="grid gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">{title}</h3>
        <Button type="button" variant="ghost" size="sm" onClick={onChange}>
          Change
          <span className="sr-only"> {title.toLowerCase()}</span>
        </Button>
      </div>
      <div className="grid gap-1 text-sm">{children}</div>
    </section>
  );
}

/** Step 4: a plain summary. Each block jumps back to its step. */
export function OnboardingReviewStep({
  companyName,
  figures,
  values,
  contactNames,
  firstPayment,
  goTo,
}: {
  companyName: string;
  figures: Figures;
  values: WizardValues;
  contactNames: { id: string; name: string; email: string | null }[];
  firstPayment: OnboardingStart["firstPayment"] | undefined;
  goTo: (step: StepIndex) => void;
}) {
  const recurring = figures.billingInterval !== "ONE_TIME";
  const periodEnd = firstPeriodEnd(values.startDate, figures.billingInterval);
  const chosen = values.services.filter((s) => s.checked);
  return (
    <div className="grid gap-5">
      <Block title="Company" onChange={() => goTo(0)}>
        <p className="font-medium wrap-anywhere">{companyName}</p>
        {contactNames.length === 0 ? (
          <p className="text-muted-foreground">No one chosen yet.</p>
        ) : (
          <ul className="grid gap-0.5">
            {contactNames.map((c) => (
              <li key={c.id} className="wrap-anywhere">
                {c.name}{" "}
                <span className="text-muted-foreground">
                  {c.email ?? "No email"}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">Gets the bills</p>
      </Block>
      <Block title="Billing" onChange={() => goTo(1)}>
        <p>
          {BILLING_INTERVAL_LABEL[figures.billingInterval]},{" "}
          <MoneyValue
            amount={figures.total}
            currency={figures.currency}
            interval={figures.billingInterval}
            vatMode="INCLUDED"
          />
        </p>
        <p>
          Starts {values.startDate ? shortDay(values.startDate) : "not chosen"}
          {recurring
            ? values.endDate
              ? `, ends ${shortDay(values.endDate)}`
              : ", until stopped"
            : ""}
        </p>
        {values.startDate ? (
          <p className="text-muted-foreground">
            First period: {shortDay(values.startDate)}
            {periodEnd ? ` – ${shortDay(periodEnd)}` : " (one-time)"}, due{" "}
            {shortDay(values.startDate)}
          </p>
        ) : null}
        <FirstProformaNote firstPayment={firstPayment} />
      </Block>
      <Block title="Services" onChange={() => goTo(2)}>
        {chosen.length === 0 ? (
          <p className="text-muted-foreground">
            No services chosen. You can add services later.
          </p>
        ) : (
          <ul className="grid gap-0.5">
            {chosen.map((s) => (
              <li key={s.serviceId} className="wrap-anywhere">
                <span className="font-medium">{s.name}</span>{" "}
                <span className="text-muted-foreground">
                  {BILLING_INTERVAL_LABEL[s.frequency]} ·{" "}
                  {s.assignee ? s.assignee.name : "Not assigned"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Block>
    </div>
  );
}
