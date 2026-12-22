"use client";

import { useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  Briefcase01Icon,
  Building03Icon,
  CheckListIcon,
  Coins01Icon,
} from "@hugeicons/core-free-icons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ERROR_STEP,
  STEPS,
  firstErrorStep,
  isDirty,
  toCreateRequest,
  toUpdateRequest,
  validateValues,
  type Figures,
  type ServiceRow,
  type StepIndex,
  type WizardErrorKey,
  type WizardErrors,
  type WizardValues,
} from "@/components/billing/onboarding-state";
import { OnboardingBillingStep } from "@/components/billing/OnboardingBillingStep";
import { OnboardingCompanyStep } from "@/components/billing/OnboardingCompanyStep";
import { OnboardingReviewStep } from "@/components/billing/OnboardingReviewStep";
import { OnboardingServicesStep } from "@/components/billing/OnboardingServicesStep";
import { StepPath, type PathStep } from "@/components/common/StepPath";
import { UnsavedChangesDialog } from "@/components/roles/UnsavedChangesDialog";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { isApiError } from "@/lib/api-error";
import { ONBOARDING_BLOCKER_TEXT } from "@/lib/engagements";
import { useAppDispatch } from "@/store";
import {
  billingApi,
  useGetOnboardingStartQuery,
  useOnboardClientMutation,
  useUpdateEngagementMutation,
} from "@/store/api/billingApi";
import type { EngagementDetail, OnboardingStart } from "@/types";

const STEP_ICONS = [
  Building03Icon,
  Coins01Icon,
  Briefcase01Icon,
  CheckListIcon,
] as const;

const FIELD_TO_KEY: Record<string, WizardErrorKey> = {
  startDate: "startDate",
  endDate: "endDate",
  billingContactIds: "contacts",
  services: "services",
};

function buildFigures(
  start: OnboardingStart,
  engagement: EngagementDetail | null,
): Figures | null {
  if (engagement) {
    return {
      billingInterval: engagement.billingInterval,
      currency: engagement.currency,
      vatRate: engagement.vatRate,
      netAmount: engagement.netAmount,
      vatAmount: engagement.vatAmount,
      total: engagement.amount,
      quotationLabel: engagement.quotation
        ? `${engagement.quotation.number} v${engagement.quotation.version}`
        : null,
      acceptedOn: null,
    };
  }
  const q = start.quotation;
  if (!q) return null;
  return {
    billingInterval: q.billingInterval,
    currency: q.currency,
    vatRate: q.vatRate,
    netAmount: q.netAmount,
    vatAmount: q.vatAmount,
    total: q.total,
    quotationLabel: `${q.number} v${q.version}`,
    acceptedOn: format(new Date(q.decidedAt), "d MMM yyyy"),
  };
}

function buildValues(
  start: OnboardingStart,
  engagement: EngagementDetail | null,
): WizardValues {
  if (engagement) {
    return {
      startDate: engagement.startDate,
      endDate: engagement.endDate ?? "",
      contactIds: engagement.billingContacts.map((c) => c.id),
      services: engagement.services
        .filter((s) => s.status !== "ENDED")
        .map((s) => ({
          serviceId: s.serviceId,
          name: s.name,
          frequency: s.frequency,
          fromPackage: null,
          checked: true,
          assignee: s.assignee
            ? {
                id: s.assignee.id,
                name: s.assignee.name,
                roleName: "",
                invited: false,
              }
            : null,
        })),
    };
  }
  // The people the quotation went to are ticked, else the ones already marked, else the main contact.
  const quoted = start.contacts.filter(
    (c) => c.quotationRecipient || c.isBillingContact,
  );
  const picked =
    quoted.length > 0 ? quoted : start.contacts.filter((c) => c.isPrimary);
  return {
    startDate: start.defaultStartDate,
    endDate: "",
    contactIds: picked.map((c) => c.id),
    services: start.services.map(
      (s): ServiceRow => ({
        serviceId: s.serviceId,
        name: s.name,
        frequency: s.frequency,
        fromPackage: s.fromPackage,
        checked: true,
        assignee: null,
      }),
    ),
  };
}

type BodyProps = {
  start: OnboardingStart;
  engagement: EngagementDetail | null;
  dirtyRef: { current: boolean };
  busyRef: { current: boolean };
  onRequestClose: () => void;
  onDone: () => void;
};

function WizardBody({
  start,
  engagement,
  dirtyRef,
  busyRef,
  onRequestClose,
  onDone,
}: BodyProps) {
  const changing = engagement !== null;
  const figures = buildFigures(start, engagement);
  const [initial] = useState(() => buildValues(start, engagement));
  const [values, setValues] = useState<WizardValues>(initial);
  const [step, setStep] = useState<StepIndex>(changing ? 3 : 0);
  const [furthest, setFurthest] = useState<StepIndex>(changing ? 3 : 0);
  const [errors, setErrors] = useState<WizardErrors>({});
  const [stale, setStale] = useState(false);
  const [finished, setFinished] = useState(false);
  const [onboard, onboardState] = useOnboardClientMutation();
  const [update, updateState] = useUpdateEngagementMutation();
  const saving = onboardState.isLoading || updateState.isLoading;
  const dispatch = useAppDispatch();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  const dirty = isDirty(values, initial);
  const guard = useUnsavedChangesGuard(dirty && !finished);
  useEffect(() => {
    dirtyRef.current = dirty && !finished;
  }, [dirty, finished, dirtyRef]);
  useEffect(() => {
    busyRef.current = saving;
  }, [saving, busyRef]);
  useEffect(
    () => () => {
      dirtyRef.current = false;
      busyRef.current = false;
    },
    [dirtyRef, busyRef],
  );
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  if (!figures || (!changing && start.blocker)) {
    const text = start.blocker
      ? ONBOARDING_BLOCKER_TEXT[start.blocker]
      : ONBOARDING_BLOCKER_TEXT.NO_ACCEPTED_QUOTATION;
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 px-6 pb-6">
          <Alert>
            <AlertDescription role="status">{text}</AlertDescription>
          </Alert>
        </div>
        <SheetFooter className="flex-row justify-end border-t">
          <Button type="button" variant="secondary" onClick={onRequestClose}>
            Close
          </Button>
        </SheetFooter>
      </div>
    );
  }

  const range = {
    min:
      changing && initial.startDate < start.startDateRange.min
        ? initial.startDate
        : start.startDateRange.min,
    max:
      changing && initial.startDate > start.startDateRange.max
        ? initial.startDate
        : start.startDateRange.max,
  };
  const startUntouched = changing && values.startDate === initial.startDate;

  function clearError(key: WizardErrorKey) {
    setErrors((e) => (e[key] || e.form ? { ...e, [key]: undefined, form: undefined } : e));
  }

  function go(next: StepIndex) {
    setStep(next);
    setFurthest((f) => (next > f ? next : f) as StepIndex);
  }

  function next() {
    if (!figures) return;
    const found = validateValues(values, figures, range, startUntouched);
    // Only the current step's errors block moving on.
    const here = (Object.keys(found) as WizardErrorKey[]).filter(
      (k) => ERROR_STEP[k] === step,
    );
    if (here.length > 0) {
      setErrors(found);
      return;
    }
    setErrors({});
    go(Math.min(step + 1, 3) as StepIndex);
  }

  async function save() {
    if (!figures) return;
    const found = validateValues(values, figures, range, startUntouched);
    const bad = firstErrorStep(found);
    setErrors(found);
    if (bad !== null) {
      setStep(bad);
      return;
    }
    try {
      if (engagement) {
        const body = toUpdateRequest(values, initial, figures);
        if (Object.keys(body).length === 0) {
          toast.info("Nothing was changed");
        } else {
          await update({
            id: engagement.id,
            dealId: engagement.deal.id,
            version: engagement.updatedAt,
            body,
          }).unwrap();
          toast.success("Setup changed");
        }
      } else {
        await onboard({
          dealId: start.deal.id,
          body: toCreateRequest(values, figures),
        }).unwrap();
        toast.success(`${start.company.name} is set up`);
      }
      setFinished(true);
      onDone();
    } catch (err) {
      if (!isApiError(err)) {
        setErrors({ form: "Something went wrong. Try again." });
        return;
      }
      if (err.status === 412) {
        setStale(true);
        return;
      }
      if (err.status === 404) {
        toast.error("This setup is no longer available.");
        setFinished(true);
        onDone();
        return;
      }
      const placed: WizardErrors = {};
      for (const [field, messages] of Object.entries(err.fieldErrors ?? {})) {
        const key = FIELD_TO_KEY[field];
        if (key) placed[key] = messages.join(". ");
      }
      const target = firstErrorStep(placed);
      if (target !== null) {
        setErrors(placed);
        setStep(target);
        return;
      }
      setErrors({ form: err.message });
    }
  }

  function reload() {
    if (engagement) {
      dispatch(
        billingApi.util.invalidateTags([
          { type: "Engagement", id: engagement.id },
          { type: "Engagement", id: `ACCOUNT-${engagement.account.id}` },
          { type: "Engagement", id: `deal-${engagement.deal.id}` },
        ]),
      );
    }
    setFinished(true);
    onDone();
  }

  const pathSteps: PathStep[] = STEPS.map((label, i) => ({
    key: label,
    label,
    state: i < step ? "passed" : i === step ? "current" : "ahead",
    icon: STEP_ICONS[i],
    disabled: saving || i > furthest,
    onClick: () => setStep(i as StepIndex),
  }));

  const chosenContacts = start.contacts.filter((c) =>
    values.contactIds.includes(c.id),
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-6 pb-4">
        <StepPath
          steps={pathSteps}
          ariaLabel="Set up steps"
          layout="grid"
        />
      </div>
      <div className="flex-1 overflow-y-auto px-6 pb-6">
        <div aria-live="polite" className="grid gap-3">
          {stale ? (
            <Alert variant="destructive">
              <AlertDescription role="alert">
                Someone changed this setup. Reload to see the latest.{" "}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={reload}
                >
                  Reload
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}
          {errors.form ? (
            <Alert variant="destructive">
              <AlertDescription role="alert">{errors.form}</AlertDescription>
            </Alert>
          ) : null}
        </div>
        <h3
          ref={headingRef}
          tabIndex={-1}
          className="my-4 text-base font-semibold outline-none"
        >
          {step + 1}. {STEPS[step]}
        </h3>
        {step === 0 ? (
          <OnboardingCompanyStep
            start={start}
            contactIds={values.contactIds}
            disabled={saving}
            error={errors.contacts}
            onToggle={(id, checked) => {
              clearError("contacts");
              setValues((v) => ({
                ...v,
                contactIds: checked
                  ? v.contactIds.includes(id)
                    ? v.contactIds
                    : [...v.contactIds, id]
                  : v.contactIds.filter((c) => c !== id),
              }));
            }}
          />
        ) : null}
        {step === 1 ? (
          <OnboardingBillingStep
            figures={figures}
            firstPayment={start.firstPayment}
            range={range}
            startDate={values.startDate}
            endDate={values.endDate}
            disabled={saving}
            startError={errors.startDate}
            endError={errors.endDate}
            onStartDate={(value) => {
              clearError("startDate");
              clearError("endDate");
              setValues((v) => ({ ...v, startDate: value }));
            }}
            onEndDate={(value) => {
              clearError("endDate");
              setValues((v) => ({ ...v, endDate: value }));
            }}
          />
        ) : null}
        {step === 2 ? (
          <OnboardingServicesStep
            rows={values.services}
            fallbackFrequency={figures.billingInterval}
            disabled={saving}
            error={errors.services}
            onChange={(services) => {
              clearError("services");
              setValues((v) => ({ ...v, services }));
            }}
          />
        ) : null}
        {step === 3 ? (
          <OnboardingReviewStep
            companyName={start.company.name}
            figures={figures}
            values={values}
            contactNames={chosenContacts}
            firstPayment={start.firstPayment}
            goTo={(target) => setStep(target)}
          />
        ) : null}
      </div>
      <SheetFooter className="flex-row justify-end border-t">
        {step === 0 ? (
          <Button
            type="button"
            variant="secondary"
            onClick={onRequestClose}
            disabled={saving}
          >
            Cancel
          </Button>
        ) : (
          <Button
            type="button"
            variant="secondary"
            onClick={() => setStep((step - 1) as StepIndex)}
            disabled={saving}
          >
            Back
          </Button>
        )}
        {step < 3 ? (
          <Button type="button" onClick={next} disabled={saving}>
            Next
          </Button>
        ) : (
          <Button type="button" onClick={() => void save()} disabled={saving}>
            {saving
              ? "Saving…"
              : changing
                ? "Save changes"
                : "Set up client"}
          </Button>
        )}
      </SheetFooter>
      <UnsavedChangesDialog
        open={guard.open}
        onKeepEditing={guard.keepEditing}
        onDiscard={guard.discard}
        description="Your answers for this setup have not been saved."
      />
    </div>
  );
}

function WizardLoader({
  dealId,
  openedAt,
  engagement,
  ...rest
}: Omit<BodyProps, "start"> & { dealId: string; openedAt: number }) {
  const query = useGetOnboardingStartQuery(dealId, {
    refetchOnMountOrArgChange: true,
  });
  // The form starts on data fetched after the sheet opened, then latches: a later refetch never resets it.
  const [latched, setLatched] = useState<OnboardingStart | null>(null);
  if (
    !latched &&
    query.currentData &&
    query.fulfilledTimeStamp !== undefined &&
    query.fulfilledTimeStamp >= openedAt
  ) {
    setLatched(query.currentData);
  }

  if (!latched) {
    if (query.isError && !query.isFetching) {
      return (
        <div className="grid justify-items-start gap-3 px-6">
          <Alert variant="destructive">
            <AlertDescription role="alert">
              The setup could not be loaded. Try again.
            </AlertDescription>
          </Alert>
          <Button
            type="button"
            variant="outline"
            onClick={() => void query.refetch()}
          >
            Retry
          </Button>
        </div>
      );
    }
    return (
      <div
        aria-busy="true"
        aria-label="Loading setup"
        className="flex flex-col gap-3 px-6"
      >
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  }
  return <WizardBody start={latched} engagement={engagement} {...rest} />;
}

/**
 * "Set up client" (create, `engagement` null) and "Change setup" (edit). A wide right sheet with four
 * steps: Company, Billing, Services, Review. Price, VAT, currency and one-time or recurring come from
 * the accepted quotation and are shown, never typed. Stays mounted and is driven by `open`.
 */
export function OnboardingWizard({
  open,
  session,
  openedAt,
  dealId,
  engagement,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  openedAt: number;
  dealId: string;
  /** The setup to change; null sets up a new one. Keep it set until `onExited`. */
  engagement: EngagementDetail | null;
  onClose: () => void;
  onExited: () => void;
}) {
  const dirtyRef = useRef(false);
  const busyRef = useRef(false);
  const [confirmClose, setConfirmClose] = useState(false);

  function requestClose() {
    if (busyRef.current) return;
    if (dirtyRef.current) setConfirmClose(true);
    else onClose();
  }

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (!next) requestClose();
        }}
        onOpenChangeComplete={(isOpen) => {
          if (!isOpen) {
            setConfirmClose(false);
            onExited();
          }
        }}
      >
        <SheetContent className="w-full data-[side=right]:w-full data-[side=right]:sm:max-w-2xl motion-reduce:transition-none motion-reduce:duration-0">
          <SheetHeader>
            <SheetTitle>{engagement ? "Change setup" : "Set up client"}</SheetTitle>
            <SheetDescription>
              {engagement
                ? "Change the dates, who gets the bills or the services. The price comes from the quotation."
                : "Four short steps. The price and VAT come from the accepted quotation."}
            </SheetDescription>
          </SheetHeader>
          <WizardLoader
            key={session}
            dealId={dealId}
            openedAt={openedAt}
            engagement={engagement}
            dirtyRef={dirtyRef}
            busyRef={busyRef}
            onRequestClose={requestClose}
            onDone={() => {
              dirtyRef.current = false;
              onClose();
            }}
          />
        </SheetContent>
      </Sheet>
      <UnsavedChangesDialog
        open={confirmClose}
        onKeepEditing={() => setConfirmClose(false)}
        onDiscard={() => {
          setConfirmClose(false);
          dirtyRef.current = false;
          onClose();
        }}
        description="Your answers for this setup have not been saved."
      />
    </>
  );
}
