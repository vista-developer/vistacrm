"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ChoiceButtons } from "@/components/common/ChoiceButtons";
import { OptionSelect } from "@/components/common/OptionSelect";
import { ScrollDialogContent } from "@/components/common/ScrollDialogContent";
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
  REMINDER_CHANNEL_LABEL,
  REMINDER_ROLE_LABEL,
  REMINDER_SUBJECT_FACTS,
  REMINDER_SUBJECT_LABEL,
  REMINDER_TIMING_LABEL,
  describeOffset,
  formatMinutes,
} from "@/lib/reminders";
import {
  useCreateReminderRuleMutation,
  useUpdateReminderRuleMutation,
} from "@/store/api/remindersApi";
import type {
  CreateReminderRuleRequest,
  ReminderChannel,
  ReminderRecipientRole,
  ReminderRuleItem,
  ReminderSubject,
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
  person: boolean;
  manager: boolean;
  inApp: boolean;
  email: boolean;
  grouped: boolean;
};

type FieldKey = "day" | "time" | "minutes" | "to" | "how" | "grouped";
type Errors = Partial<Record<FieldKey, string>>;

function startValues(
  rule: ReminderRuleItem | null,
  subject: ReminderSubject,
): Values {
  const facts = REMINDER_SUBJECT_FACTS[subject];
  if (!rule) {
    return {
      timing: "DAY_AT_TIME",
      offset: String(facts.defaultOffsetDays),
      time: DEFAULT_SEND_TIME,
      minutes: String(DEFAULT_MINUTES_BEFORE),
      person: true,
      manager: false,
      inApp: true,
      email: false,
      grouped: true,
    };
  }
  return {
    timing: rule.timing,
    offset: String(rule.offsetDays ?? 0),
    time: rule.sendTime ?? DEFAULT_SEND_TIME,
    minutes: String(rule.minutesBefore ?? DEFAULT_MINUTES_BEFORE),
    person: rule.recipientRoles.includes(facts.primaryRole),
    manager: rule.recipientRoles.includes("REPORTING_MANAGER"),
    inApp: rule.channels.includes("IN_APP"),
    email: rule.channels.includes("EMAIL"),
    grouped: rule.grouped,
  };
}

function rolesOf(
  values: Values,
  subject: ReminderSubject,
): ReminderRecipientRole[] {
  return [
    ...(values.person ? [REMINDER_SUBJECT_FACTS[subject].primaryRole] : []),
    ...(values.manager ? ["REPORTING_MANAGER" as const] : []),
  ];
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

/** The timing fields as the API wants them. A reminder before its time is never grouped. */
function timingFields(values: Values) {
  return values.timing === "DAY_AT_TIME"
    ? {
        offsetDays: Number(values.offset),
        sendTime: values.time,
        grouped: values.grouped,
      }
    : { minutesBefore: Number(values.minutes), grouped: false };
}

/** Only what differs from `rule`; changing the timing sends all the fields of the new one. */
function changesFor(rule: ReminderRuleItem, values: Values) {
  const subject = rule.subject;
  const changes: Omit<UpdateReminderRuleRequest, "id" | "version"> = {};
  const fields = timingFields(values);
  if (values.timing !== rule.timing) {
    changes.timing = values.timing;
    Object.assign(changes, fields);
  } else if (values.timing === "DAY_AT_TIME") {
    if (fields.offsetDays !== rule.offsetDays) changes.offsetDays = fields.offsetDays;
    if (fields.sendTime !== rule.sendTime) changes.sendTime = fields.sendTime;
    if (fields.grouped !== rule.grouped) changes.grouped = fields.grouped;
  } else if (fields.minutesBefore !== rule.minutesBefore) {
    changes.minutesBefore = fields.minutesBefore;
  }
  if (!sameSet(rolesOf(values, subject), rule.recipientRoles)) {
    changes.recipientRoles = rolesOf(values, subject);
  }
  if (!sameSet(channelsOf(values), rule.channels)) {
    changes.channels = channelsOf(values);
  }
  return changes;
}

function check(values: Values): Errors {
  const errors: Errors = {};
  if (values.timing === "DAY_AT_TIME" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(values.time)) {
    errors.time = "Enter a time";
  }
  if (!values.person && !values.manager) errors.to = "Choose at least one person";
  if (!values.inApp && !values.email) errors.how = "Choose at least one way";
  return errors;
}

const SERVER_FIELD: Record<string, FieldKey> = {
  offsetDays: "day",
  sendTime: "time",
  minutesBefore: "minutes",
  recipientRoles: "to",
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
  const [create] = useCreateReminderRuleMutation();
  const [update] = useUpdateReminderRuleMutation();
  const [values, setValues] = useState<Values>(() => startValues(rule, subject));
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<{ message: string; stale: boolean } | null>(null);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);

  const dirty = rule ? Object.keys(changesFor(rule, values)).length > 0 : true;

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
    const first = (["day", "time", "minutes", "to", "how"] as const).find(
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
    const found = check(values);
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
          ...changesFor(rule, values),
        }).unwrap();
        toast.success("Reminder saved");
      } else {
        const body: CreateReminderRuleRequest = {
          subject,
          timing: values.timing,
          ...timingFields(values),
          channels: channelsOf(values),
          recipientRoles: rolesOf(values, subject),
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

  return (
    <form onSubmit={submit} className="grid gap-5" noValidate>
      {facts.hasOwnTime ? (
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

      {before ? (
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
          {(
            [
              ["person", facts.primaryRole],
              ["manager", "REPORTING_MANAGER"],
            ] as const
          ).map(([key, role]) => (
            <div key={key} className="flex items-center gap-2">
              <Checkbox
                id={key === "person" ? `${uid}-to` : `${uid}-to-${key}`}
                checked={values[key]}
                disabled={pending}
                {...invalid("to")}
                onCheckedChange={(on) => change({ [key]: on }, ["to"])}
              />
              <Label htmlFor={key === "person" ? `${uid}-to` : `${uid}-to-${key}`}>
                {REMINDER_ROLE_LABEL[role]}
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
