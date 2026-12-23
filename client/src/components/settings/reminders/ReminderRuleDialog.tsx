"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ChoiceButtons } from "@/components/common/ChoiceButtons";
import { OptionSelect } from "@/components/common/OptionSelect";
import { ScrollDialogContent } from "@/components/common/ScrollDialogContent";
import { ReminderDaysField } from "@/components/settings/reminders/ReminderDaysField";
import { ServiceFilterField } from "@/components/settings/reminders/ServiceFilterField";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { isApiError } from "@/lib/api-error";
import {
  DAY_OPTIONS,
  DEFAULT_MINUTES_BEFORE,
  DEFAULT_SEND_TIME,
  MINUTE_OPTIONS,
  dailyAllowedFor,
  factsFor,
  isServiceSubject,
  reminderRoleLabel,
  usesDayList,
  whenChanges,
  whenFields,
  whenFromRule,
  type PaymentWhen,
  REMINDER_CHANNEL_LABEL,
  REMINDER_SUBJECT_FACTS,
  REMINDER_SUBJECT_LABEL,
  REMINDER_TIMING_LABEL,
  describeOffset,
  formatMinutes,
} from "@/lib/reminders";
import {
  useListReminderRuleSubjectsQuery,
  useCreateReminderRuleMutation,
  useUpdateReminderRuleMutation,
} from "@/store/api/remindersApi";
import type {
  CreateReminderRuleRequest,
  ReminderChannel,
  ReminderRecipientRole,
  ReminderRuleItem,
  ReminderSubject,
  ReminderSubjectFacts,
  ReminderTiming,
  UpdateReminderRuleRequest,
} from "@/types";

const TIMING_OPTIONS = (["DAY_AT_TIME", "BEFORE_TIME"] as const).map((value) => ({
  value,
  label: REMINDER_TIMING_LABEL[value],
}));

type Values = {
  timing: ReminderTiming;
  offset: string;
  time: string;
  minutes: string;
  /** The staff people to remind, from the roles the kind offers. */
  roles: ReminderRecipientRole[];
  inApp: boolean;
  email: boolean;
  grouped: boolean;
  /** Payment and service reminders: specific days or every day. Its time is `time`. */
  when: PaymentWhen;
  /** Service reminders only: the services it is limited to (empty: all). */
  serviceIds: string[];
};

type FieldKey =
  | "day"
  | "time"
  | "minutes"
  | "services"
  | "to"
  | "how"
  | "grouped";
type Errors = Partial<Record<FieldKey, string>>;

/** The roles a reminder can go to, in display order. */
function roleOptions(
  subject: ReminderSubject,
  facts: ReminderSubjectFacts,
): ReminderRecipientRole[] {
  if (usesDayList(subject)) {
    return facts.recipientRoles.filter((role) => role !== "CLIENT_BILLING_CONTACTS");
  }
  return [REMINDER_SUBJECT_FACTS[subject].primaryRole, "REPORTING_MANAGER"];
}

function startValues(
  rule: ReminderRuleItem | null,
  subject: ReminderSubject,
): Values {
  const local = REMINDER_SUBJECT_FACTS[subject];
  if (!rule) {
    const service = isServiceSubject(subject);
    const due = subject === "PAYMENT_DUE" || subject === "SERVICE_DUE";
    return {
      timing: usesDayList(subject) ? "DAYS_AT_TIME" : "DAY_AT_TIME",
      offset: String(local.defaultOffsetDays),
      time: DEFAULT_SEND_TIME,
      minutes: String(DEFAULT_MINUTES_BEFORE),
      roles: [local.primaryRole],
      inApp: true,
      email: false,
      grouped: true,
      when: {
        timing: "DAYS_AT_TIME",
        days: [due ? 0 : service ? 1 : 3],
        start: due ? -3 : 1,
        time: DEFAULT_SEND_TIME,
      },
      serviceIds: [],
    };
  }
  const when = whenFromRule(rule, DEFAULT_SEND_TIME);
  return {
    timing: rule.timing,
    offset: String(rule.offsetDays ?? 0),
    time: rule.sendTime ?? DEFAULT_SEND_TIME,
    minutes: String(rule.minutesBefore ?? DEFAULT_MINUTES_BEFORE),
    roles: rule.recipientRoles,
    inApp: rule.channels.includes("IN_APP"),
    email: rule.channels.includes("EMAIL"),
    grouped: rule.grouped,
    when,
    serviceIds: rule.serviceIds,
  };
}

function rolesOf(
  values: Values,
  options: readonly ReminderRecipientRole[],
): ReminderRecipientRole[] {
  return options.filter((role) => values.roles.includes(role));
}

function channelsOf(values: Values): ReminderChannel[] {
  return [
    ...(values.inApp ? ["IN_APP" as const] : []),
    ...(values.email ? ["EMAIL" as const] : []),
  ];
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item) => b.includes(item));
}

const whenOf = (values: Values): PaymentWhen => ({
  ...values.when,
  time: values.time,
});

/** The timing fields as the API wants them. A reminder before its time is never grouped. */
function timingFields(values: Values, payment: boolean) {
  if (payment) return { ...whenFields(whenOf(values)), grouped: values.grouped };
  return values.timing === "DAY_AT_TIME"
    ? {
        timing: values.timing,
        offsetDays: Number(values.offset),
        sendTime: values.time,
        grouped: values.grouped,
      }
    : {
        timing: values.timing,
        minutesBefore: Number(values.minutes),
        grouped: false,
      };
}

/** Only what differs from `rule`; changing the timing sends all the fields of the new one. */
function changesFor(
  rule: ReminderRuleItem,
  values: Values,
  options: readonly ReminderRecipientRole[],
) {
  const changes: Omit<UpdateReminderRuleRequest, "id" | "version"> = {};
  if (isServiceSubject(rule.subject) && !sameSet(values.serviceIds, rule.serviceIds)) {
    changes.serviceIds = values.serviceIds;
  }
  if (usesDayList(rule.subject)) {
    Object.assign(changes, whenChanges(rule, whenOf(values)));
    if (values.grouped !== rule.grouped) changes.grouped = values.grouped;
  } else {
    if (values.timing !== rule.timing) {
      Object.assign(changes, timingFields(values, false));
    } else if (values.timing === "DAY_AT_TIME") {
      const offsetDays = Number(values.offset);
      if (offsetDays !== rule.offsetDays) changes.offsetDays = offsetDays;
      if (values.time !== rule.sendTime) changes.sendTime = values.time;
      if (values.grouped !== rule.grouped) changes.grouped = values.grouped;
    } else {
      const minutesBefore = Number(values.minutes);
      if (minutesBefore !== rule.minutesBefore) changes.minutesBefore = minutesBefore;
    }
  }
  if (!sameSet(rolesOf(values, options), rule.recipientRoles)) {
    changes.recipientRoles = rolesOf(values, options);
  }
  if (!sameSet(channelsOf(values), rule.channels)) {
    changes.channels = channelsOf(values);
  }
  return changes;
}

function check(values: Values, payment: boolean): Errors {
  const errors: Errors = {};
  if (payment && values.when.timing === "DAYS_AT_TIME" && values.when.days.length === 0) {
    errors.day = "Choose at least one day";
  }
  if (values.timing !== "BEFORE_TIME" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(values.time)) {
    errors.time = "Enter a time";
  }
  if (values.roles.length === 0) errors.to = "Choose at least one person";
  if (!values.inApp && !values.email) errors.how = "Choose at least one way";
  return errors;
}

const SERVER_FIELD: Record<string, FieldKey> = {
  timing: "day",
  offsetDays: "day",
  offsetDaysList: "day",
  sendTime: "time",
  minutesBefore: "minutes",
  recipientRoles: "to",
  serviceIds: "services",
  channels: "how",
  grouped: "grouped",
};

function ReminderForm({
  rule,
  subject,
  onClose,
  onReload,
  onBusyChange,
}: {
  rule: ReminderRuleItem | null;
  subject: ReminderSubject;
  onClose: () => void;
  onReload: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const uid = useId();
  const facts = REMINDER_SUBJECT_FACTS[subject];
  const payment = usesDayList(subject);
  const { data: serverFacts } = useListReminderRuleSubjectsQuery();
  const subjectFacts = factsFor(subject, serverFacts);
  const options = roleOptions(subject, subjectFacts);
  const withServiceFilter = subjectFacts.serviceFilter;
  const [create] = useCreateReminderRuleMutation();
  const [update] = useUpdateReminderRuleMutation();
  const [values, setValues] = useState<Values>(() => startValues(rule, subject));
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<{ message: string; stale: boolean } | null>(null);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);

  const dirty = rule ? Object.keys(changesFor(rule, values, options)).length > 0 : true;

  // A rule from the server can have a day or minutes the lists do not: show it as an extra option.
  const allowedDays = DAY_OPTIONS.filter(
    (o) => facts.minOffsetDays === null || Number(o.value) >= facts.minOffsetDays,
  );
  const dayOptions = allowedDays.some((o) => o.value === values.offset)
    ? allowedDays
    : [
        ...allowedDays,
        { value: values.offset, label: describeOffset(Number(values.offset)) },
      ].sort((a, b) => Number(a.value) - Number(b.value));
  const minuteOptions = MINUTE_OPTIONS.some((o) => o.value === values.minutes)
    ? MINUTE_OPTIONS
    : [
        ...MINUTE_OPTIONS,
        { value: values.minutes, label: formatMinutes(Number(values.minutes)) },
      ].sort((a, b) => Number(a.value) - Number(b.value));

  function change(patch: Partial<Values>, clears: FieldKey[]) {
    setValues((prev) => ({ ...prev, ...patch }));
    setErrors((prev) => {
      const next = { ...prev };
      for (const key of clears) delete next[key];
      return next;
    });
  }

  function focusFirst(found: Errors) {
    const first = (["day", "time", "minutes", "services", "to", "how"] as const).find(
      (key) => found[key],
    );
    if (first)
      requestAnimationFrame(() =>
        document.getElementById(`${uid}-${first}`)?.focus(),
      );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || !dirty) return;
    setFormError(null);
    const found = check(values, payment);
    if (Object.keys(found).length > 0) {
      setErrors(found);
      focusFirst(found);
      return;
    }
    setErrors({});
    submitting.current = true;
    setPending(true);
    onBusyChange(true);
    try {
      if (rule) {
        await update({
          id: rule.id,
          version: rule.version,
          ...changesFor(rule, values, options),
        }).unwrap();
        toast.success("Reminder saved");
      } else {
        const body: CreateReminderRuleRequest = {
          subject,
          ...timingFields(values, payment),
          channels: channelsOf(values),
          recipientRoles: rolesOf(values, options),
          ...(withServiceFilter ? { serviceIds: values.serviceIds } : {}),
        };
        await create(body).unwrap();
        toast.success("Reminder added");
      }
      onClose();
    } catch (failure) {
      if (!isApiError(failure)) {
        setFormError({ message: "Could not save. Try again.", stale: false });
        return;
      }
      if (failure.status === 404) {
        toast.error("This reminder no longer exists.");
        onClose();
        return;
      }
      const placed: Errors = {};
      for (const [name, messages] of Object.entries(failure.fieldErrors ?? {})) {
        const key = SERVER_FIELD[name];
        if (key && messages[0]) placed[key] = messages[0];
      }
      setErrors(placed);
      focusFirst(placed);
      setFormError(
        Object.keys(placed).length > 0
          ? null
          : { message: failure.message, stale: failure.status === 409 },
      );
    } finally {
      submitting.current = false;
      setPending(false);
      onBusyChange(false);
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
  const before = facts.hasOwnTime && values.timing === "BEFORE_TIME";
  const changeWhen = (patch: PaymentWhen) =>
    change({ when: patch, time: patch.time }, ["day", "time"]);

  return (
    <form onSubmit={submit} className="grid gap-5" noValidate>
      {payment ? (
        <div className="grid gap-5">
          <FieldSet className="min-w-0 gap-1.5">
            <FieldLegend variant="label" className="mb-2">
              When
            </FieldLegend>
            <ReminderDaysField
              id={`${uid}-day`}
              value={whenOf(values)}
              range={subjectFacts.staffDays}
              timings={subjectFacts.timings}
              disabled={pending}
              error={errors.day}
              endsOnDueDay={subject === "PAYMENT_DUE"}
              subject={subject}
              dailyAllowed={dailyAllowedFor(
                subjectFacts,
                rolesOf(values, options),
              )}
              onChange={changeWhen}
            />
          </FieldSet>
          <div className="grid max-w-48 min-w-0 content-start gap-1.5">
            <Label htmlFor={`${uid}-time`}>At</Label>
            <Input
              id={`${uid}-time`}
              type="time"
              value={values.time}
              disabled={pending}
              {...invalid("time")}
              onChange={(e) => change({ time: e.target.value }, ["time"])}
            />
            {errorText("time")}
          </div>
          {withServiceFilter ? (
            <ServiceFilterField
              id={`${uid}-services`}
              value={values.serviceIds}
              disabled={pending}
              error={errors.services}
              onChange={(serviceIds) => change({ serviceIds }, ["services"])}
            />
          ) : null}
        </div>
      ) : null}

      {!payment && facts.hasOwnTime ? (
        <FieldSet className="min-w-0 gap-1.5">
          <FieldLegend variant="label" className="mb-2">
            When
          </FieldLegend>
          <ChoiceButtons
            label="When"
            options={TIMING_OPTIONS}
            value={values.timing}
            disabled={pending}
            firstFieldMarker
            onChange={(timing) =>
              change({ timing }, ["day", "time", "minutes", "grouped"])
            }
          />
          {before ? (
            <p className="text-sm text-muted-foreground">
              Only for follow-ups with a time.
            </p>
          ) : null}
        </FieldSet>
      ) : null}

      {payment ? null : before ? (
        <div className="grid min-w-0 content-start gap-1.5">
          <Label htmlFor={`${uid}-minutes`}>How long before</Label>
          <OptionSelect
            id={`${uid}-minutes`}
            value={values.minutes}
            options={minuteOptions}
            disabled={pending}
            invalid={Boolean(errors.minutes)}
            onChange={(minutes) => change({ minutes }, ["minutes"])}
          />
          {errorText("minutes")}
        </div>
      ) : (
        <div className="grid grid-cols-2 items-start gap-4">
          <div className="grid min-w-0 content-start gap-1.5">
            <Label htmlFor={`${uid}-day`}>Day</Label>
            <OptionSelect
              id={`${uid}-day`}
              value={values.offset}
              options={dayOptions}
              disabled={pending}
              invalid={Boolean(errors.day)}
              onChange={(offset) => change({ offset }, ["day"])}
            />
            {errorText("day")}
          </div>
          <div className="grid min-w-0 content-start gap-1.5">
            <Label htmlFor={`${uid}-time`}>At</Label>
            <Input
              id={`${uid}-time`}
              type="time"
              value={values.time}
              disabled={pending}
              {...invalid("time")}
              onChange={(e) => change({ time: e.target.value }, ["time"])}
            />
            {errorText("time")}
          </div>
        </div>
      )}

      <FieldSet className="min-w-0 gap-1.5">
        <FieldLegend variant="label" className="mb-2">
          Send to
        </FieldLegend>
        <div className="flex flex-wrap gap-x-8 gap-y-3">
          {options.map((role, index) => (
            <div key={role} className="flex items-center gap-2">
              <Checkbox
                id={index === 0 ? `${uid}-to` : `${uid}-to-${role}`}
                checked={values.roles.includes(role)}
                disabled={pending}
                {...invalid("to")}
                onCheckedChange={(on) => {
                  const roles = on
                    ? [...values.roles, role]
                    : values.roles.filter((r) => r !== role);
                  // "Every day" is not offered to every person: fall back to specific days.
                  const fallback =
                    payment &&
                    values.when.timing === "DAILY" &&
                    !dailyAllowedFor(subjectFacts, rolesOf({ ...values, roles }, options))
                      ? {
                          when: {
                            ...values.when,
                            timing: "DAYS_AT_TIME" as const,
                            days: [values.when.start],
                          },
                        }
                      : {};
                  change({ roles, ...fallback }, ["to", "day"]);
                }}
              />
              <Label htmlFor={index === 0 ? `${uid}-to` : `${uid}-to-${role}`}>
                {reminderRoleLabel(subject, role)}
              </Label>
            </div>
          ))}
        </div>
        {errorText("to")}
      </FieldSet>

      <FieldSet className="min-w-0 gap-1.5">
        <FieldLegend variant="label" className="mb-2">
          How
        </FieldLegend>
        <div className="flex flex-wrap gap-x-8 gap-y-3">
          {(
            [
              ["inApp", "IN_APP"],
              ["email", "EMAIL"],
            ] as const
          ).map(([key, channel]) => (
            <div key={key} className="flex items-center gap-2">
              <Checkbox
                id={key === "inApp" ? `${uid}-how` : `${uid}-how-${key}`}
                checked={values[key]}
                disabled={pending}
                {...invalid("how")}
                onCheckedChange={(on) => change({ [key]: on }, ["how"])}
              />
              <Label htmlFor={key === "inApp" ? `${uid}-how` : `${uid}-how-${key}`}>
                {REMINDER_CHANNEL_LABEL[channel]}
              </Label>
            </div>
          ))}
        </div>
        {values.email ? (
          <p className="text-sm text-muted-foreground">Sent to their login email.</p>
        ) : null}
        {errorText("how")}
      </FieldSet>

      {before ? null : (
        <div className="grid gap-1.5">
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor={`${uid}-grouped`}>One message per person</Label>
            <Switch
              id={`${uid}-grouped`}
              checked={values.grouped}
              disabled={pending}
              aria-describedby={`${uid}-grouped-hint`}
              onCheckedChange={(grouped) => change({ grouped }, ["grouped"])}
            />
          </div>
          <p id={`${uid}-grouped-hint`} className="text-sm text-muted-foreground">
            Everything due at this time goes in one message.
          </p>
          {errorText("grouped")}
        </div>
      )}

      <div aria-live="polite">
        {formError ? (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-wrap items-center gap-3">
              {formError.message}
              {formError.stale ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    onReload();
                    onClose();
                  }}
                >
                  Reload
                </Button>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending || !dirty}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Add a reminder or change one. Stays mounted and is driven by `open`; the form is
 * keyed by `session`, so each opening starts fresh. A save that meets someone else's change (409)
 * shows the message with Reload, which reloads the list and closes this.
 */
export function ReminderRuleDialog({
  open,
  session,
  value,
  onClose,
  onExited,
  onReload,
}: {
  open: boolean;
  session: number;
  /** `{ rule: null, subject }` adds a reminder of that kind. Keep it set until `onExited`. */
  value: { rule: ReminderRuleItem | null; subject: ReminderSubject } | null;
  onClose: () => void;
  onExited: () => void;
  onReload: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const rule = value?.rule ?? null;
  const subject = value?.subject ?? "FOLLOW_UP_DUE";
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onExited();
      }}
    >
      <ScrollDialogContent
        showCloseButton={!busy}
        initialFocus={() =>
          document.querySelector<HTMLElement>("[data-first-field]")
        }
      >
        <DialogHeader>
          <DialogTitle>{rule ? "Edit reminder" : "Add reminder"}</DialogTitle>
          <DialogDescription>{REMINDER_SUBJECT_LABEL[subject]}</DialogDescription>
        </DialogHeader>
        {value ? (
          <ReminderForm
            key={session}
            rule={rule}
            subject={subject}
            onClose={onClose}
            onReload={onReload}
            onBusyChange={setBusy}
          />
        ) : null}
      </ScrollDialogContent>
    </Dialog>
  );
}
