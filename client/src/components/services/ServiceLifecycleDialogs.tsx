"use client";

import { useId, useState, type FormEvent } from "react";
import { addDays, format } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { DatePicker, parseDay } from "@/components/common/DatePicker";
import {
  DialogFailure,
  FieldMessage,
  ServiceDialogShell,
  useDialogSubmit,
} from "@/components/services/ServiceDialog";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { shortDay } from "@/lib/engagements";
import { NO_CLIENT_ACCESS } from "@/lib/service-work";
import {
  useEndClientServiceMutation,
  usePauseClientServiceMutation,
  useResumeClientServiceMutation,
} from "@/store/api/clientServicesApi";
import type { ClientServiceItem } from "@/types";

type DialogProps = {
  open: boolean;
  session: number;
  service: ClientServiceItem | null;
  onClose: () => void;
  onExited: () => void;
};

function subject(service: ClientServiceItem): string {
  return `${service.service.name} for ${service.client.name ?? NO_CLIENT_ACCESS}`;
}

function PauseForm({
  service,
  setBusy,
  onClose,
}: {
  service: ClientServiceItem;
  setBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const [pause] = usePauseClientServiceMutation();
  const submit = useDialogSubmit(setBusy);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (submit.pending) return;
    const ok = await submit.run(() =>
      pause({ id: service.id, version: service.updatedAt }).unwrap(),
    );
    if (ok) {
      toast.success(`${service.service.name} paused`);
      onClose();
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Pause this service</DialogTitle>
        <DialogDescription>
          {subject(service)}. No new work is made while it is paused. Work that
          is already on the board stays there, marked &ldquo;Service
          paused&rdquo;.
        </DialogDescription>
      </DialogHeader>
      <form className="grid gap-4" onSubmit={(e) => void onSubmit(e)}>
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
          <Button type="submit" disabled={submit.pending}>
            {submit.pending ? "Pausing…" : "Pause service"}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

export function PauseServiceDialog({
  open,
  session,
  service,
  onClose,
  onExited,
}: DialogProps) {
  return (
    <ServiceDialogShell open={open} onClose={onClose} onExited={onExited}>
      {(setBusy) =>
        service ? (
          <PauseForm
            key={session}
            service={service}
            setBusy={setBusy}
            onClose={onClose}
          />
        ) : null
      }
    </ServiceDialogShell>
  );
}

function ResumeForm({
  service,
  setBusy,
  onClose,
}: {
  service: ClientServiceItem;
  setBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const uid = useId();
  const today = useCompanyToday();
  const [resume] = useResumeClientServiceMutation();
  const submit = useDialogSubmit(setBusy);
  const earliest = service.nextPeriodStart;
  const [from, setFrom] = useState(
    earliest && earliest > today ? earliest : today,
  );
  const [error, setError] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (submit.pending) return;
    if (!from) {
      setError("Choose when work continues");
      return;
    }
    if (earliest && from < earliest) {
      setError("Choose a date after the last planned work");
      return;
    }
    setError("");
    const ok = await submit.run(() =>
      resume({
        id: service.id,
        version: service.updatedAt,
        body: { continueFrom: from },
      }).unwrap(),
    );
    if (ok) {
      toast.success(`${service.service.name} resumed`);
      onClose();
    }
  }

  const message = error || submit.fieldErrors.continueFrom;
  return (
    <>
      <DialogHeader>
        <DialogTitle>Resume this service</DialogTitle>
        <DialogDescription>
          {subject(service)}. Work for the time in between is not made.
        </DialogDescription>
      </DialogHeader>
      <form className="grid gap-4" noValidate onSubmit={(e) => void onSubmit(e)}>
        <Field className="gap-1.5">
          <FieldLabel htmlFor={`${uid}-from`}>Continue from</FieldLabel>
          <DatePicker
            id={`${uid}-from`}
            value={from}
            label="Continue from"
            min={earliest ?? undefined}
            required
            disabled={submit.pending}
            invalid={Boolean(message)}
            describedBy={message ? `${uid}-from-error` : undefined}
            onChange={(next) => {
              setFrom(next);
              setError("");
              submit.clearField("continueFrom");
            }}
          />
          <FieldMessage id={`${uid}-from-error`} text={message} />
        </Field>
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
          <Button type="submit" disabled={submit.pending}>
            {submit.pending ? "Resuming…" : "Resume service"}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

export function ResumeServiceDialog({
  open,
  session,
  service,
  onClose,
  onExited,
}: DialogProps) {
  return (
    <ServiceDialogShell open={open} onClose={onClose} onExited={onExited}>
      {(setBusy) =>
        service ? (
          <ResumeForm
            key={session}
            service={service}
            setBusy={setBusy}
            onClose={onClose}
          />
        ) : null
      }
    </ServiceDialogShell>
  );
}

function EndForm({
  service,
  setBusy,
  onClose,
}: {
  service: ClientServiceItem;
  setBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const uid = useId();
  const today = useCompanyToday();
  const [end] = useEndClientServiceMutation();
  const submit = useDialogSubmit(setBusy);
  const [endDate, setEndDate] = useState(today);
  const [error, setError] = useState("");
  const latest = (() => {
    const base = parseDay(today);
    return base ? format(addDays(base, 365), "yyyy-MM-dd") : undefined;
  })();

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (submit.pending) return;
    if (!endDate) {
      setError("Choose the last day");
      return;
    }
    if (endDate < service.startDate || (latest && endDate > latest)) {
      setError("Choose a date between the start and a year from today");
      return;
    }
    setError("");
    const ok = await submit.run(() =>
      end({
        id: service.id,
        version: service.updatedAt,
        body: { endDate },
      }).unwrap(),
    );
    if (ok) {
      toast.success(
        endDate <= today
          ? `${service.service.name} ended`
          : `${service.service.name} ends on ${shortDay(endDate)}`,
      );
      onClose();
    }
  }

  const message = error || submit.fieldErrors.endDate;
  return (
    <>
      <DialogHeader>
        <DialogTitle>End this service</DialogTitle>
        <DialogDescription>
          {subject(service)}. Planned work that nobody started after the last
          day is removed. Work that was started stays.
        </DialogDescription>
      </DialogHeader>
      <form className="grid gap-4" noValidate onSubmit={(e) => void onSubmit(e)}>
        <Field className="gap-1.5">
          <FieldLabel htmlFor={`${uid}-end`}>Last day</FieldLabel>
          <DatePicker
            id={`${uid}-end`}
            value={endDate}
            label="Last day"
            min={service.startDate}
            max={latest}
            required
            disabled={submit.pending}
            invalid={Boolean(message)}
            describedBy={message ? `${uid}-end-error` : undefined}
            onChange={(next) => {
              setEndDate(next);
              setError("");
              submit.clearField("endDate");
            }}
          />
          <FieldMessage id={`${uid}-end-error`} text={message} />
        </Field>
        <DialogFailure failure={submit.failure} onReload={onClose} />
        <DialogFooter className="max-md:[&_button]:h-11">
          <Button
            type="button"
            variant="outline"
            disabled={submit.pending}
            onClick={onClose}
          >
            Keep it
          </Button>
          <Button type="submit" variant="destructive" disabled={submit.pending}>
            {submit.pending ? "Ending…" : "End service"}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

export function EndServiceDialog({
  open,
  session,
  service,
  onClose,
  onExited,
}: DialogProps) {
  return (
    <ServiceDialogShell open={open} onClose={onClose} onExited={onExited}>
      {(setBusy) =>
        service ? (
          <EndForm
            key={session}
            service={service}
            setBusy={setBusy}
            onClose={onClose}
          />
        ) : null
      }
    </ServiceDialogShell>
  );
}
