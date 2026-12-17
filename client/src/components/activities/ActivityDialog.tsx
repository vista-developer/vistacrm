"use client";

import {
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { SquareLock02Icon } from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { DatePicker } from "@/components/common/DatePicker";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { isApiError } from "@/lib/api-error";
import { ACTIVITY_NOUN, ENTITY_LABEL } from "@/lib/activities";
import { companyParts } from "@/lib/company-time";
import { ACTIVITY_SUBJECT_MAX_LENGTH, NOTE_MAX_LENGTH } from "@/lib/constants";
import {
  useAddActivityMutation,
  useUpdateActivityMutation,
} from "@/store/api/activitiesApi";
import type {
  ActivityType,
  ReassignEntity,
  TimelineActivity,
  UpdateActivityRequest,
} from "@/types";

/** What the dialog is for: the record the entry belongs to, and a new entry or the one to edit. */
export type ActivityDialogValue = {
  entity: ReassignEntity;
  recordId: string;
  recordName: string;
  type: ActivityType;
  /** Set when editing. */
  activity?: TimelineActivity;
};

type FieldKey = "date" | "time" | "subject" | "body";
type FieldErrors = Partial<Record<FieldKey, string>>;

const BODY_LABEL: Record<ActivityType, string> = {
  NOTE: "Note",
  CALL: "What was discussed?",
  WHATSAPP: "What was discussed?",
  MEETING: "What was discussed?",
  EMAIL: "What was it about?",
};

const ARTICLE: Record<ActivityType, string> = {
  NOTE: "a note",
  CALL: "a call",
  WHATSAPP: "a WhatsApp message",
  MEETING: "a meeting",
  EMAIL: "an email",
};

function capitalised(word: string) {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function ActivityForm({
  value,
  onClose,
  onBusyChange,
}: {
  value: ActivityDialogValue;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const uid = useId();
  const today = useCompanyToday();
  const timeZone = useCompanyTimeZone();
  const { type, activity } = value;
  const timed = type !== "NOTE";
  const withSubject = type === "MEETING" || type === "EMAIL";
  const [add] = useAddActivityMutation();
  const [update] = useUpdateActivityMutation();
  // Starts at the saved time when editing, or now in the company's time zone.
  const [start] = useState(() => companyParts(activity?.at ?? new Date(), timeZone));
  const [date, setDate] = useState(start.date);
  const [time, setTime] = useState(start.time);
  const [subject, setSubject] = useState(activity?.subject ?? "");
  const [body, setBody] = useState(activity?.body ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const id = (key: string) => `${uid}-${key}`;

  const clear = (key: FieldKey) =>
    setErrors((prev) =>
      key in prev
        ? Object.fromEntries(Object.entries(prev).filter(([k]) => k !== key))
        : prev,
    );
  const errorProps = (key: FieldKey) =>
    errors[key]
      ? {
          "aria-invalid": true as const,
          "aria-describedby": id(`${key}-error`),
        }
      : {};
  const errorText = (key: FieldKey) =>
    errors[key] ? (
      <p
        id={id(`${key}-error`)}
        role="alert"
        className="text-sm text-destructive"
      >
        {errors[key]}
      </p>
    ) : null;

  function focusFirst(found: FieldErrors) {
    const first = (["date", "time", "subject", "body"] as const).find(
      (key) => found[key],
    );
    if (first) {
      requestAnimationFrame(() => document.getElementById(id(first))?.focus());
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    setFormError(null);
    const found: FieldErrors = {};
    const text = body.trim();
    if (timed) {
      if (!date) found.date = "Choose a date";
      if (!time) found.time = "Enter a time";
      const now = companyParts(new Date(), timeZone);
      // An untouched time is not sent when editing, so it is not checked either.
      const changed = !activity || date !== start.date || time !== start.time;
      if (changed && date && time && (date > now.date || (date === now.date && time > now.time)))
        found.time = "Choose a time that has already passed";
    }
    if (!text) found.body = "Enter some text";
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
      if (activity) {
        const changes: UpdateActivityRequest = { id: activity.id };
        if (text !== activity.body) changes.body = text;
        if (withSubject && subject.trim() !== (activity.subject ?? "")) {
          changes.subject = subject.trim() === "" ? null : subject.trim();
        }
        if (timed && (date !== start.date || time !== start.time)) {
          changes.date = date;
          changes.time = time;
        }
        // Nothing changed: there is nothing to save.
        if (Object.keys(changes).length > 1) await update(changes).unwrap();
      } else {
        await add({
          entity: value.entity,
          recordId: value.recordId,
          type,
          body: text,
          ...(withSubject && subject.trim() ? { subject: subject.trim() } : {}),
          ...(timed ? { date, time } : {}),
        }).unwrap();
      }
      toast.success(`${capitalised(ACTIVITY_NOUN[type])} saved`);
      onClose();
    } catch (failure) {
      if (!isApiError(failure)) {
        setFormError("Could not save. Try again.");
        return;
      }
      const placed: FieldErrors = {};
      for (const key of ["date", "time", "subject", "body"] as const) {
        const message = failure.fieldErrors?.[key]?.[0];
        if (message) placed[key] = message;
      }
      setErrors(placed);
      focusFirst(placed);
      setFormError(Object.keys(placed).length > 0 ? null : failure.message);
    } finally {
      submitting.current = false;
      setPending(false);
      onBusyChange(false);
    }
  }

  function submitWithShortcut(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <div className="grid min-w-0 content-start gap-1.5">
        <Label htmlFor={id("record")}>{ENTITY_LABEL[value.entity]}</Label>
        <InputGroup className="border-transparent bg-muted">
          <InputGroupInput
            id={id("record")}
            readOnly
            value={value.recordName}
            title={value.recordName}
            className="text-ellipsis"
          />
          <InputGroupAddon align="inline-end">
            <HugeiconsIcon
              icon={SquareLock02Icon}
              strokeWidth={2}
              aria-hidden="true"
              className="size-3.5"
            />
          </InputGroupAddon>
        </InputGroup>
      </div>
      {timed && (
        <div className="grid grid-cols-2 items-start gap-4">
          <div className="grid min-w-0 content-start gap-1.5">
            <Label htmlFor={id("date")}>Date</Label>
            <DatePicker
              id={id("date")}
              label="Date"
              value={date}
              max={today}
              required
              disabled={pending}
              invalid={Boolean(errors.date)}
              describedBy={errors.date ? id("date-error") : undefined}
              onChange={(next) => {
                clear("date");
                clear("time");
                setDate(next);
              }}
            />
            {errorText("date")}
          </div>
          <div className="grid min-w-0 content-start gap-1.5">
            <Label htmlFor={id("time")}>Time</Label>
            <Input
              id={id("time")}
              type="time"
              value={time}
              disabled={pending}
              {...errorProps("time")}
              onChange={(event) => {
                clear("time");
                setTime(event.target.value);
              }}
            />
            {errorText("time")}
          </div>
        </div>
      )}
      {withSubject && (
        <div className="grid min-w-0 content-start gap-1.5">
          <Label htmlFor={id("subject")}>Subject</Label>
          <Input
            id={id("subject")}
            data-first-field=""
            maxLength={ACTIVITY_SUBJECT_MAX_LENGTH}
            placeholder="Optional"
            value={subject}
            disabled={pending}
            {...errorProps("subject")}
            onChange={(event) => {
              clear("subject");
              setSubject(event.target.value);
            }}
          />
          {errorText("subject")}
        </div>
      )}
      <div className="grid min-w-0 content-start gap-1.5">
        <Label htmlFor={id("body")}>{BODY_LABEL[type]}</Label>
        <Textarea
          id={id("body")}
          data-first-field={withSubject ? undefined : ""}
          className="min-h-28"
          maxLength={NOTE_MAX_LENGTH}
          value={body}
          readOnly={pending}
          {...errorProps("body")}
          onKeyDown={submitWithShortcut}
          onChange={(event) => {
            clear("body");
            setBody(event.target.value);
          }}
        />
        {errorText("body")}
      </div>
      <div aria-live="polite">
        {formError && (
          <Alert variant="destructive">
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        )}
      </div>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : `Save ${ACTIVITY_NOUN[type]}`}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Log a call, meeting or email, or edit any entry. Stays mounted and is driven by `open`; keep
 * `value` set until `onExited`. The form is keyed by `session`, so each opening starts fresh.
 */
export function ActivityDialog({
  open,
  session,
  value,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  value: ActivityDialogValue | null;
  onClose: () => void;
  onExited: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const type = value?.type ?? "NOTE";
  const editing = Boolean(value?.activity);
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
      <DialogContent
        showCloseButton={!busy}
        // The record field is locked, so start at the first field to fill in.
        initialFocus={() =>
          document.querySelector<HTMLElement>("[data-first-field]")
        }
      >
        <DialogHeader>
          <DialogTitle>
            {editing
              ? `Edit ${ACTIVITY_NOUN[type]}`
              : `Log ${ARTICLE[type]}`}
          </DialogTitle>
          <DialogDescription>
            {type === "NOTE"
              ? "Change the text of this note."
              : "For something that has already happened."}
          </DialogDescription>
        </DialogHeader>
        {value ? (
          <ActivityForm
            key={session}
            value={value}
            onClose={onClose}
            onBusyChange={setBusy}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
