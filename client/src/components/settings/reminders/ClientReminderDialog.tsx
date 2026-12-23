"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ScrollDialogContent } from "@/components/common/ScrollDialogContent";
import { ReminderDaysField } from "@/components/settings/reminders/ReminderDaysField";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
import { isApiError } from "@/lib/api-error";
import {
  DEFAULT_CLIENT_SEND_TIME,
  factsFor,
  whenChanges,
  whenFields,
  whenFromRule,
  type PaymentWhen,
} from "@/lib/reminders";
import {
  useCreateReminderRuleMutation,
  useListReminderRuleSubjectsQuery,
  useUpdateReminderRuleMutation,
} from "@/store/api/remindersApi";
import type {
  CreateReminderRuleRequest,
  ReminderRecipientRole,
  ReminderRuleItem,
  ReminderSubject,
} from "@/types";

const SERVER_FIELD: Record<string, "day" | "time"> = {
  timing: "day",
  offsetDays: "day",
  offsetDaysList: "day",
  sendTime: "time",
};

/** The two client schedules: what differs between them. */
type ClientSubject = Extract<ReminderSubject, "PAYMENT_DUE" | "DOCUMENT_REQUEST">;

const CLIENT_SCHEDULE: Record<
  ClientSubject,
  {
    title: string;
    description: string;
    role: ReminderRecipientRole;
    days: { min: number; max: number };
    startDays: number[];
    start: number;
    note: string;
    savedText: string;
    setUpText: string;
  }
> = {
  PAYMENT_DUE: {
    title: "Reminders to the client",
    description:
      "Emails to the company's billing contacts while a payment is unpaid.",
    role: "CLIENT_BILLING_CONTACTS",
    days: { min: 0, max: 30 },
    startDays: [0, 3, 7],
    start: 0,
    note: "By email, to the billing contacts (or the main contact when none is marked). One email a day at most. Only for periods whose proforma was already sent. Not on days off.",
    savedText: "Client reminders saved",
    setUpText: "Client reminders set up",
  },
  DOCUMENT_REQUEST: {
    title: "Reminders to clients about documents",
    description:
      "Emails to the client after someone asks for documents from a piece of work.",
    role: "CLIENT_DOCUMENT_CONTACTS",
    days: { min: 1, max: 30 },
    startDays: [3, 7, 14],
    start: 1,
    note: "By email, to the contacts marked Sends documents (or the main contact when none is marked). One email a day at most. Not on days off. Stops when the work moves on.",
    savedText: "Document reminders saved",
    setUpText: "Document reminders set up",
  },
};

function startWhen(
  rule: ReminderRuleItem | null,
  subject: ClientSubject,
): PaymentWhen {
  if (rule) return whenFromRule(rule, DEFAULT_CLIENT_SEND_TIME);
  const config = CLIENT_SCHEDULE[subject];
  return {
    timing: "DAYS_AT_TIME",
    days: config.startDays,
    start: config.start,
    time: DEFAULT_CLIENT_SEND_TIME,
  };
}

function ClientReminderForm({
  subject,
  rule,
  onClose,
  onReload,
  onBusyChange,
}: {
  subject: ClientSubject;
  rule: ReminderRuleItem | null;
  onClose: () => void;
  onReload: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const uid = useId();
  const config = CLIENT_SCHEDULE[subject];
  const { data: serverFacts } = useListReminderRuleSubjectsQuery();
  const facts = factsFor(subject, serverFacts);
  const [create] = useCreateReminderRuleMutation();
  const [update] = useUpdateReminderRuleMutation();
  const [when, setWhen] = useState<PaymentWhen>(() => startWhen(rule, subject));
  const [errors, setErrors] = useState<{ day?: string; time?: string }>({});
  const [formError, setFormError] = useState<{
    message: string;
    stale: boolean;
  } | null>(null);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);

  const dirty = rule ? Object.keys(whenChanges(rule, when)).length > 0 : true;

  function change(next: PaymentWhen) {
    setWhen(next);
    setErrors({});
  }

  function focusFirst(found: { day?: string; time?: string }) {
    const key = found.day ? "day" : found.time ? "time" : null;
    if (key)
      requestAnimationFrame(() =>
        document.getElementById(`${uid}-${key}`)?.focus(),
      );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || !dirty) return;
    setFormError(null);
    const found: { day?: string; time?: string } = {};
    if (when.timing === "DAYS_AT_TIME" && when.days.length === 0) {
      found.day = "Choose at least one day";
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(when.time)) found.time = "Enter a time";
    if (found.day || found.time) {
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
          ...whenChanges(rule, when),
        }).unwrap();
        toast.success(config.savedText);
      } else {
        const body: CreateReminderRuleRequest = {
          subject,
          ...whenFields(when),
          channels: ["EMAIL"],
          recipientRoles: [config.role],
          grouped: true,
        };
        await create(body).unwrap();
        toast.success(config.setUpText);
      }
      onClose();
    } catch (failure) {
      if (!isApiError(failure)) {
        setFormError({ message: "Could not save. Try again.", stale: false });
        return;
      }
      if (failure.status === 404) {
        toast.error("These reminders no longer exist.");
        onClose();
        return;
      }
      const placed: { day?: string; time?: string } = {};
      let other: string | null = null;
      for (const [name, messages] of Object.entries(failure.fieldErrors ?? {})) {
        const key = SERVER_FIELD[name];
        if (key && messages[0]) placed[key] = messages[0];
        else if (messages[0]) other = messages[0];
      }
      setErrors(placed);
      focusFirst(placed);
      setFormError(
        Object.keys(placed).length > 0
          ? null
          : {
              message: other ?? failure.message,
              // 409: the client already has a schedule, or it was changed by someone else.
              stale: failure.status === 409,
            },
      );
    } finally {
      submitting.current = false;
      setPending(false);
      onBusyChange(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-5" noValidate>
      <FieldSet className="min-w-0 gap-1.5">
        <FieldLegend variant="label" className="mb-2">
          When
        </FieldLegend>
        <ReminderDaysField
          id={`${uid}-day`}
          value={when}
          range={facts.clientDays ?? config.days}
          timings={facts.timings}
          subject={subject}
          disabled={pending}
          error={errors.day}
          onChange={change}
        />
      </FieldSet>

      <div className="grid max-w-48 min-w-0 content-start gap-1.5">
        <Label htmlFor={`${uid}-time`}>Send at</Label>
        <Input
          id={`${uid}-time`}
          type="time"
          value={when.time}
          disabled={pending}
          aria-invalid={errors.time ? true : undefined}
          aria-describedby={errors.time ? `${uid}-time-error` : undefined}
          onChange={(e) => change({ ...when, time: e.target.value })}
        />
        {errors.time ? (
          <p id={`${uid}-time-error`} role="alert" className="text-sm text-destructive">
            {errors.time}
          </p>
        ) : null}
      </div>

      <p className="text-sm text-muted-foreground">{config.note}</p>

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
 * "Reminders to the client": the one schedule per company that emails a client's contacts, on
 * specific days or every working day. `subject` picks which: `PAYMENT_DUE` (billing contacts while
 * a payment is unpaid, the default) or `DOCUMENT_REQUEST` (contacts who send documents while the
 * work waits for them). Stays mounted and is driven by `open`; the form is keyed by `session` so
 * each opening starts fresh. `value.rule` is the existing schedule, or null to set it up. Keep
 * `value` set until `onExited`.
 */
export function ClientReminderDialog({
  subject = "PAYMENT_DUE",
  open,
  session,
  value,
  onClose,
  onExited,
  onReload,
}: {
  subject?: ClientSubject;
  open: boolean;
  session: number;
  value: { rule: ReminderRuleItem | null } | null;
  onClose: () => void;
  onExited: () => void;
  onReload: () => void;
}) {
  const [busy, setBusy] = useState(false);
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
          <DialogTitle>{CLIENT_SCHEDULE[subject].title}</DialogTitle>
          <DialogDescription>
            {CLIENT_SCHEDULE[subject].description}
          </DialogDescription>
        </DialogHeader>
        {value ? (
          <ClientReminderForm
            key={session}
            subject={subject}
            rule={value.rule}
            onClose={onClose}
            onReload={onReload}
            onBusyChange={setBusy}
          />
        ) : null}
      </ScrollDialogContent>
    </Dialog>
  );
}
