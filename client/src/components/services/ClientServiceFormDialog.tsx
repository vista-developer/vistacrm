"use client";

import { useId, useState, type FormEvent } from "react";
import { addMonths, format } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { DatePicker, parseDay } from "@/components/common/DatePicker";
import { OptionSelect } from "@/components/common/OptionSelect";
import { ClientServiceAssigneeSelect } from "@/components/services/ClientServiceAssigneeSelect";
import {
  DUE_DAYS_MAX,
  DUE_MONTHS_MAX,
  DueRuleFields,
  readDueNumber,
} from "@/components/services/DueRuleFields";
import {
  DialogFailure,
  FieldMessage,
  ServiceDialogShell,
  useDialogSubmit,
} from "@/components/services/ServiceDialog";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { usePermission } from "@/hooks/usePermission";
import { BILLING_INTERVAL_LABEL, BILLING_INTERVALS } from "@/lib/deals";
import { dayAfter, shortDay } from "@/lib/engagements";
import {
  CLIENT_SERVICE_STATUS_LABEL,
  NO_CLIENT_ACCESS,
  dueRuleText,
  firstWorkPreview,
} from "@/lib/service-work";
import { useListServicesQuery } from "@/store/api/catalogApi";
import {
  useAddClientServiceMutation,
  useUpdateClientServiceMutation,
} from "@/store/api/clientServicesApi";
import type {
  AssigneeOption,
  BillingInterval,
  ClientServiceItem,
  UpdateClientServiceRequest,
} from "@/types";

const NONE = "none";
const FREQUENCY_OPTIONS = BILLING_INTERVALS.map((value) => ({
  value,
  label: BILLING_INTERVAL_LABEL[value],
}));

/** Add a service to an active client, or change how an existing one is done. */
export type ClientServiceFormTarget =
  | { kind: "add"; accountId: string; existingServiceIds: string[] }
  | { kind: "change"; service: ClientServiceItem };

function Form({
  target,
  setBusy,
  onClose,
}: {
  target: ClientServiceFormTarget;
  setBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const uid = useId();
  const today = useCompanyToday();
  const canViewCatalog = usePermission("CATALOG", "view");
  const catalog = useListServicesQuery(undefined, { skip: !canViewCatalog });
  const [add] = useAddClientServiceMutation();
  const [update] = useUpdateClientServiceMutation();
  const submit = useDialogSubmit(setBusy);

  const existing = target.kind === "change" ? target.service : null;
  const waiting = existing?.status === "WAITING";
  const recurringDefaultStart = `${today.slice(0, 8)}01`;

  const [serviceId, setServiceId] = useState(NONE);
  const [frequency, setFrequency] = useState<BillingInterval>(
    existing?.frequency ?? "MONTHLY",
  );
  const [startDate, setStartDate] = useState(recurringDefaultStart);
  const [applyFrom, setApplyFrom] = useState("");
  const [useCatalogRule, setUseCatalogRule] = useState(
    existing ? existing.dueRule.fromCatalog : true,
  );
  const [months, setMonths] = useState(
    existing ? String(existing.dueRule.monthsAfter) : "0",
  );
  const [days, setDays] = useState(
    existing ? String(existing.dueRule.daysAfter) : "0",
  );
  const [assignee, setAssignee] = useState<AssigneeOption | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const items = catalog.data?.items ?? [];
  const chosen = items.find((s) => s.id === serviceId);
  const catalogRule = existing
    ? items.find((s) => s.id === existing.service.id)
    : chosen;
  const options = [
    {
      value: NONE,
      label: catalog.isLoading
        ? "Loading services…"
        : catalog.isError || !canViewCatalog
          ? "Services could not be loaded"
          : "Choose a service",
    },
    ...items
      .filter(
        (s) =>
          !s.archivedAt &&
          !(target.kind === "add" && target.existingServiceIds.includes(s.id)),
      )
      .map((s) => ({ value: s.id, label: s.name })),
  ];

  // The rule that applies to the preview: the client's own, or the catalog's.
  const m = readDueNumber(months, DUE_MONTHS_MAX);
  const d = readDueNumber(days, DUE_DAYS_MAX);
  const rule = useCatalogRule
    ? catalogRule
      ? { months: catalogRule.dueMonthsAfter ?? 0, days: catalogRule.dueDaysAfter ?? 0 }
      : existing?.dueRule.fromCatalog
        ? {
            months: existing.dueRule.monthsAfter,
            days: existing.dueRule.daysAfter,
          }
        : null
    : m !== null && d !== null
      ? { months: m, days: d }
      : null;

  const frequencyChanged = existing ? frequency !== existing.frequency : false;
  const previewStart = existing ? applyFrom : startDate;
  const preview =
    rule && previewStart
      ? firstWorkPreview(previewStart, frequency, rule.months, rule.days)
      : null;
  const ruleChanged = existing
    ? useCatalogRule
      ? !existing.dueRule.fromCatalog
      : existing.dueRule.fromCatalog ||
        m !== existing.dueRule.monthsAfter ||
        d !== existing.dueRule.daysAfter
    : false;
  const nothingToSave = existing ? !frequencyChanged && !ruleChanged : false;
  // The server refuses a change date more than 12 months ahead.
  const latestApply = (() => {
    const base = parseDay(today);
    return base ? format(addMonths(base, 12), "yyyy-MM-dd") : null;
  })();
  const earliestApply = existing?.startedWorkUntil
    ? dayAfter(existing.startedWorkUntil)
    : null;

  function onServiceChange(value: string) {
    setServiceId(value);
    setErrors((e) => ({ ...e, serviceId: "" }));
    submit.clearField("serviceId");
    const found = items.find((s) => s.id === value);
    if (found) {
      setFrequency(found.defaultFrequency);
      setStartDate(
        found.defaultFrequency === "ONE_TIME"
          ? today
          : recurringDefaultStart,
      );
    }
  }

  function onFrequencyChange(value: string) {
    const next = value as BillingInterval;
    setFrequency(next);
    if (!existing) {
      setStartDate(next === "ONE_TIME" ? today : recurringDefaultStart);
    }
    setErrors((e) => ({ ...e, frequency: "", applyFrom: "" }));
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (submit.pending) return;
    const found: Record<string, string> = {};
    if (!useCatalogRule) {
      if (m === null) found.dueMonthsAfter = `Enter 0 to ${DUE_MONTHS_MAX}`;
      if (d === null) found.dueDaysAfter = `Enter 0 to ${DUE_DAYS_MAX}`;
    }
    if (!existing) {
      if (serviceId === NONE) found.serviceId = "Choose a service";
      if (!startDate) found.startDate = "Choose when the first period starts";
      if (!assignee) found.assigneeId = "Choose who does it";
    } else {
      if (frequencyChanged && !applyFrom)
        found.applyFrom = "Choose when the change starts";
      if (applyFrom && latestApply && applyFrom > latestApply)
        found.applyFrom = "Choose a date within the next 12 months";
      else if (applyFrom && earliestApply && applyFrom < earliestApply)
        found.applyFrom = `Work has started up to ${shortDay(existing.startedWorkUntil ?? "")}. Choose a later date`;
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    const ok = await submit.run(async () => {
      if (!existing) {
        if (target.kind !== "add" || !assignee) return;
        await add({
          accountId: target.accountId,
          serviceId,
          frequency,
          startDate,
          assigneeId: assignee.id,
          ...(useCatalogRule
            ? {}
            : { dueMonthsAfter: m ?? 0, dueDaysAfter: d ?? 0 }),
        }).unwrap();
        toast.success(`${chosen?.name ?? "Service"} added`);
        return;
      }
      const body: UpdateClientServiceRequest = {};
      if (frequencyChanged) {
        body.frequency = frequency;
        body.applyFrom = applyFrom;
      }
      if (ruleChanged) {
        body.dueMonthsAfter = useCatalogRule ? null : (m ?? 0);
        body.dueDaysAfter = useCatalogRule ? null : (d ?? 0);
      }
      await update({
        id: existing.id,
        version: existing.updatedAt,
        body,
      }).unwrap();
      toast.success("Service saved");
    });
    if (ok) onClose();
  }

  const field = (key: string) => errors[key] || submit.fieldErrors[key];
  const dueMessage = field("dueDaysAfter") || field("dueMonthsAfter");
  const frequencyIsLocked = waiting;

  return (
    <>
      <DialogHeader>
        <DialogTitle>{existing ? "Change service" : "Add a service"}</DialogTitle>
        <DialogDescription>
          {existing
            ? `${existing.service.name} for ${existing.client.name ?? NO_CLIENT_ACCESS}.`
            : "It joins the client's active setup. Work is planned once someone is assigned."}
        </DialogDescription>
      </DialogHeader>
      <form className="grid gap-4" noValidate onSubmit={(e) => void onSubmit(e)}>
        {existing ? null : (
          <Field className="gap-1.5">
            <FieldLabel htmlFor={`${uid}-service`}>Service</FieldLabel>
            <OptionSelect
              id={`${uid}-service`}
              value={serviceId}
              options={options}
              disabled={submit.pending || catalog.isLoading || !canViewCatalog}
              invalid={Boolean(field("serviceId"))}
              onChange={onServiceChange}
            />
            <FieldMessage
              id={`${uid}-service-error`}
              text={field("serviceId")}
            />
          </Field>
        )}
        <Field className="gap-1.5">
          <FieldLabel htmlFor={`${uid}-frequency`}>How often</FieldLabel>
          <OptionSelect
            id={`${uid}-frequency`}
            value={frequency}
            options={FREQUENCY_OPTIONS}
            disabled={submit.pending || frequencyIsLocked}
            invalid={Boolean(field("frequency"))}
            onChange={onFrequencyChange}
          />
          {frequencyIsLocked ? (
            <p className="text-xs text-muted-foreground">
              This service is &ldquo;{CLIENT_SERVICE_STATUS_LABEL.WAITING}
              &rdquo;. Change how often from the client setup until then.
            </p>
          ) : null}
          <FieldMessage id={`${uid}-frequency-error`} text={field("frequency")} />
        </Field>
        {existing ? (
          frequencyChanged ? (
            <Field className="gap-1.5">
              <FieldLabel htmlFor={`${uid}-apply`}>Changes start from</FieldLabel>
              <DatePicker
                id={`${uid}-apply`}
                value={applyFrom}
                label="Changes start from"
                min={earliestApply ?? undefined}
                max={latestApply ?? undefined}
                required
                disabled={submit.pending}
                invalid={Boolean(field("applyFrom"))}
                describedBy={field("applyFrom") ? `${uid}-apply-error` : undefined}
                onChange={(next) => {
                  setApplyFrom(next);
                  setErrors((e) => ({ ...e, applyFrom: "" }));
                  submit.clearField("applyFrom");
                }}
              />
              <p className="text-xs text-muted-foreground">
                Work that has not started from this date is replaced. Earlier work
                stays.
              </p>
              <FieldMessage id={`${uid}-apply-error`} text={field("applyFrom")} />
            </Field>
          ) : null
        ) : (
          <Field className="gap-1.5">
            <FieldLabel htmlFor={`${uid}-start`}>First period starts</FieldLabel>
            <DatePicker
              id={`${uid}-start`}
              value={startDate}
              label="First period starts"
              required
              disabled={submit.pending}
              invalid={Boolean(field("startDate"))}
              describedBy={field("startDate") ? `${uid}-start-error` : undefined}
              onChange={(next) => {
                setStartDate(next);
                setErrors((e) => ({ ...e, startDate: "" }));
                submit.clearField("startDate");
              }}
            />
            <FieldMessage id={`${uid}-start-error`} text={field("startDate")} />
          </Field>
        )}

        <div className="grid gap-3">
          <div className="flex items-start gap-3">
            <Switch
              id={`${uid}-catalog-rule`}
              checked={useCatalogRule}
              disabled={submit.pending}
              onCheckedChange={(checked) => {
                setUseCatalogRule(checked);
                setErrors((e) => ({
                  ...e,
                  dueMonthsAfter: "",
                  dueDaysAfter: "",
                }));
              }}
            />
            <label htmlFor={`${uid}-catalog-rule`} className="grid gap-0.5 text-sm">
              <span>Use the catalog rule for due dates</span>
              <span className="text-xs text-muted-foreground">
                {rule && useCatalogRule
                  ? `Due ${dueRuleText(
                      { monthsAfter: rule.months, daysAfter: rule.days },
                      frequency,
                    ).toLowerCase()}.`
                  : "Turn off to set the due date for this client only."}
              </span>
            </label>
          </div>
          {useCatalogRule ? null : (
            <DueRuleFields
              idPrefix={`${uid}-due`}
              months={months}
              days={days}
              frequency={frequency}
              label="Due after the period ends, for this client"
              monthsError={field("dueMonthsAfter")}
              daysError={field("dueDaysAfter")}
              disabled={submit.pending}
              onMonthsChange={(next) => {
                setMonths(next);
                setErrors((e) => ({ ...e, dueMonthsAfter: "" }));
                submit.clearField("dueMonthsAfter");
              }}
              onDaysChange={(next) => {
                setDays(next);
                setErrors((e) => ({ ...e, dueDaysAfter: "" }));
                submit.clearField("dueDaysAfter");
              }}
            />
          )}
          {useCatalogRule && dueMessage ? (
            <FieldMessage id={`${uid}-due-error`} text={dueMessage} />
          ) : null}
        </div>

        {existing ? null : (
          <Field className="gap-1.5">
            <FieldLabel htmlFor={`${uid}-assignee`}>Who does it</FieldLabel>
            <ClientServiceAssigneeSelect
              id={`${uid}-assignee`}
              value={assignee}
              disabled={submit.pending}
              invalid={Boolean(field("assigneeId"))}
              describedBy={
                field("assigneeId") ? `${uid}-assignee-error` : undefined
              }
              onChange={(next) => {
                setAssignee(next);
                setErrors((e) => ({ ...e, assigneeId: "" }));
                submit.clearField("assigneeId");
              }}
            />
            <FieldMessage
              id={`${uid}-assignee-error`}
              text={field("assigneeId")}
            />
          </Field>
        )}

        <p
          className="rounded-xl bg-muted/50 px-3 py-2 text-sm text-muted-foreground"
          aria-live="polite"
        >
          {preview ? (
            <>
              First work: {preview.period}, due{" "}
              <span className="text-foreground">{shortDay(preview.due)}</span>
            </>
          ) : existing && !frequencyChanged ? (
            "Change how often or the due rule to see the new dates."
          ) : (
            "Choose a service and a start date to see the first work."
          )}
        </p>

        <DialogFailure failure={submit.failure} onReload={onClose} />
        <DialogFooter className="max-md:[&_button]:h-11">
          <Button
            type="button"
            variant="outline"
            disabled={submit.pending}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={submit.pending || nothingToSave}>
            {submit.pending ? "Saving…" : existing ? "Save" : "Add service"}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

/** Add a service to a client after the first payment, or change one. Fields start fresh each time. */
export function ClientServiceFormDialog({
  open,
  session,
  target,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  target: ClientServiceFormTarget | null;
  onClose: () => void;
  onExited: () => void;
}) {
  return (
    <ServiceDialogShell open={open} onClose={onClose} onExited={onExited}>
      {(setBusy) =>
        target ? (
          <Form key={session} target={target} setBusy={setBusy} onClose={onClose} />
        ) : null
      }
    </ServiceDialogShell>
  );
}
