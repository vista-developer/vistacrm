import { firstPeriodEnd } from "@/lib/engagements";
import type {
  AssigneeOption,
  BillingInterval,
  OnboardClientRequest,
  OnboardingStart,
} from "@/types";

export type ServiceRow = {
  serviceId: string;
  name: string;
  frequency: BillingInterval;
  fromPackage: string | null;
  checked: boolean;
  assignee: AssigneeOption | null;
};

export type WizardValues = {
  startDate: string;
  /** "" means no end date. */
  endDate: string;
  contactIds: string[];
  services: ServiceRow[];
};

/** What the setup copies from the quotation; shown read-only. */
export type Figures = {
  billingInterval: BillingInterval;
  currency: string;
  vatRate: string;
  netAmount: string;
  vatAmount: string;
  total: string;
  /** "QT-0001 v2" */
  quotationLabel: string | null;
  /** "20 Dec 2026", when known. */
  acceptedOn: string | null;
};

export type WizardErrorKey = "startDate" | "endDate" | "contacts" | "services";
export type WizardErrors = Partial<Record<WizardErrorKey | "form", string>>;

export const STEPS = ["Company", "Billing", "Services", "Review"] as const;
export type StepIndex = 0 | 1 | 2 | 3;

/** The step where each error is shown. */
export const ERROR_STEP: Record<WizardErrorKey, StepIndex> = {
  contacts: 0,
  startDate: 1,
  endDate: 1,
  services: 2,
};

export const MSG_NO_BILLING_CONTACT = "Choose who gets the bills";
export const MSG_START_RANGE = "Choose a date within a year of today";
export const MSG_END_BEFORE = "The end date must be after the first period ends";

/** Client-side checks that mirror the server's; the server still decides. */
export function validateValues(
  values: WizardValues,
  figures: Figures,
  range: OnboardingStart["startDateRange"],
  /** A start date that was not touched is not checked against the range again. */
  startUntouched = false,
): WizardErrors {
  const errors: WizardErrors = {};
  if (values.contactIds.length === 0) {
    errors.contacts = MSG_NO_BILLING_CONTACT;
  }
  if (
    values.startDate === "" ||
    (!startUntouched &&
      (values.startDate < range.min || values.startDate > range.max))
  ) {
    errors.startDate = MSG_START_RANGE;
  } else if (figures.billingInterval !== "ONE_TIME" && values.endDate) {
    const end = firstPeriodEnd(values.startDate, figures.billingInterval);
    if (end && values.endDate < end) errors.endDate = MSG_END_BEFORE;
  }
  return errors;
}

export function firstErrorStep(errors: WizardErrors): StepIndex | null {
  const keys = (Object.keys(ERROR_STEP) as WizardErrorKey[]).filter(
    (k) => errors[k],
  );
  if (keys.length === 0) return null;
  return Math.min(...keys.map((k) => ERROR_STEP[k])) as StepIndex;
}

export function chosenServices(values: WizardValues) {
  return values.services
    .filter((s) => s.checked)
    .map((s) => ({
      serviceId: s.serviceId,
      frequency: s.frequency,
      assigneeId: s.assignee?.id ?? null,
    }));
}

/** The body of a new setup. Nothing about money is ever sent. */
export function toCreateRequest(
  values: WizardValues,
  figures: Figures,
): OnboardClientRequest {
  return {
    startDate: values.startDate,
    endDate:
      figures.billingInterval === "ONE_TIME" ? null : values.endDate || null,
    billingContactIds: values.contactIds,
    services: chosenServices(values),
  };
}

/** Only what changed, so an unchanged start date is never sent after the first payment arrived. */
export function toUpdateRequest(
  values: WizardValues,
  initial: WizardValues,
  figures: Figures,
): Partial<OnboardClientRequest> {
  const body: Partial<OnboardClientRequest> = {};
  if (values.startDate !== initial.startDate) body.startDate = values.startDate;
  if (
    figures.billingInterval !== "ONE_TIME" &&
    values.endDate !== initial.endDate
  ) {
    body.endDate = values.endDate || null;
  }
  const ids = (v: WizardValues) => [...v.contactIds].sort().join(",");
  if (ids(values) !== ids(initial)) body.billingContactIds = values.contactIds;
  const services = (v: WizardValues) => JSON.stringify(chosenServices(v));
  if (services(values) !== services(initial)) {
    body.services = chosenServices(values);
  }
  return body;
}

export function isDirty(values: WizardValues, initial: WizardValues): boolean {
  return (
    JSON.stringify(values) !== JSON.stringify(initial)
  );
}
