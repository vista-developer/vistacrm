"use client";

import { YourSignatureBlock } from "@/components/profile/YourSignatureBlock";
import { useId, useState, type FormEvent } from "react";
import { addDays } from "date-fns";
import { skipToken } from "@reduxjs/toolkit/query";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  DatePicker,
  formatDayValue,
  parseDay,
} from "@/components/common/DatePicker";
import {
  DialogFailure,
  FieldMessage,
  ServiceDialogShell,
  useDialogSubmit,
} from "@/components/services/ServiceDialog";
import {
  workClientName,
  workTitle,
} from "@/components/services/service-work-text";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { usePermission } from "@/hooks/usePermission";
import { isApiError } from "@/lib/api-error";
import {
  describeAskTo,
  describeDocumentSchedule,
  documentEmailOutcome,
  hasOpenDocumentRequest,
} from "@/lib/document-requests";
import {
  useAskForDocumentsMutation,
  useGetServiceCycleQuery,
} from "@/store/api/clientServicesApi";
import { useListReminderRulesQuery } from "@/store/api/remindersApi";
import type { DocumentAskTo, ServiceWorkDetail } from "@/types";

const MESSAGE_MAX = 1000;
const SEND_BY_MAX_DAYS = 365;

function Form({
  work,
  setBusy,
  onClose,
}: {
  work: ServiceWorkDetail;
  setBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const uid = useId();
  const today = useCompanyToday();
  const [ask] = useAskForDocumentsMutation();
  const submit = useDialogSubmit(setBusy);
  const open = hasOpenDocumentRequest(work.documentRequest)
    ? work.documentRequest
    : null;
  const [message, setMessage] = useState(open?.message ?? "");
  const [sendBy, setSendBy] = useState(open?.sendBy ?? "");
  const [errors, setErrors] = useState<{ message?: string; sendBy?: string }>(
    {},
  );

  // Only people who may open Settings > Reminders can read the schedule; others get a general line.
  const canSeeReminders = usePermission("REMINDERS", "view");
  const { data: rules } = useListReminderRulesQuery(
    canSeeReminders ? { subject: "DOCUMENT_REQUEST" } : skipToken,
  );
  const schedule = rules?.items.find((rule) => rule.isClientSchedule) ?? null;

  const askTo: DocumentAskTo | null = work.askTo;
  const nobody = askTo !== null && askTo.count === 0;
  const canAsk = work.actions.ask && askTo !== null && askTo.count > 0;
  const lastDay = parseDay(today);
  const maxSendBy = lastDay
    ? formatDayValue(addDays(lastDay, SEND_BY_MAX_DAYS))
    : undefined;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (submit.pending || !canAsk) return;
    const text = message.trim();
    const found: { message?: string; sendBy?: string } = {};
    if (!text) found.message = "Write what you need";
    else if (text.length > MESSAGE_MAX) found.message = "Up to 1000 characters";
    if (sendBy && (sendBy < today || (maxSendBy && sendBy > maxSendBy))) {
      found.sendBy = "Choose a date from today up to a year ahead";
    }
    setErrors(found);
    if (found.message || found.sendBy) return;
    const ok = await submit.run(async () => {
      const saved = await ask({
        id: work.id,
        version: work.updatedAt,
        body: { message: text, sendBy: sendBy || null },
      }).unwrap();
      const outcome = documentEmailOutcome(saved.documentRequest);
      if (outcome.ok) toast.success(outcome.text);
      else toast.warning(outcome.text);
    });
    if (ok) onClose();
  }

  const messageError = errors.message ?? submit.fieldErrors.message;
  const sendByError = errors.sendBy ?? submit.fieldErrors.sendBy;
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {open ? "Ask again" : "Ask the client for documents"}
        </DialogTitle>
        <DialogDescription>
          {workTitle(work)} for {workClientName(work)}. The work moves to
          Waiting for documents.
        </DialogDescription>
      </DialogHeader>
      <form className="grid gap-4" noValidate onSubmit={(e) => void onSubmit(e)}>
        {askTo ? (
          nobody ? (
            <Alert variant="destructive">
              <AlertDescription role="alert">
                Nobody at this client can be asked. Mark a contact as Sends
                documents, or add an email to the main contact.
              </AlertDescription>
            </Alert>
          ) : (
            <p className="text-sm text-muted-foreground">
              To: {describeAskTo(askTo)}
            </p>
          )
        ) : null}
        {!work.actions.ask && !nobody ? (
          <Alert>
            <AlertDescription role="status">
              The client can&apos;t be asked from here right now. The work may
              be done or skipped, its service paused or ended, or the client
              no longer active.
            </AlertDescription>
          </Alert>
        ) : null}
        <Field className="gap-1.5">
          <FieldLabel htmlFor={`${uid}-message`}>What do you need?</FieldLabel>
          <Textarea
            id={`${uid}-message`}
            rows={6}
            maxLength={MESSAGE_MAX}
            value={message}
            disabled={submit.pending}
            placeholder="For example: bank statements for January to March, and all sales invoices"
            aria-invalid={messageError ? true : undefined}
            aria-describedby={
              messageError
                ? `${uid}-message-error ${uid}-count`
                : `${uid}-count`
            }
            onChange={(e) => {
              setMessage(e.target.value);
              setErrors((x) => ({ ...x, message: undefined }));
              submit.clearField("message");
            }}
          />
          <div className="flex items-start justify-between gap-3">
            <FieldMessage id={`${uid}-message-error`} text={messageError} />
            <p
              id={`${uid}-count`}
              className="ms-auto text-xs text-muted-foreground tabular-nums"
            >
              {message.length} / {MESSAGE_MAX}
            </p>
          </div>
        </Field>
        <YourSignatureBlock />
        <Field className="gap-1.5">
          <FieldLabel htmlFor={`${uid}-send-by`}>
            Please send by (optional)
          </FieldLabel>
          <DatePicker
            id={`${uid}-send-by`}
            value={sendBy}
            label="Please send by"
            min={today}
            max={maxSendBy}
            disabled={submit.pending}
            invalid={Boolean(sendByError)}
            describedBy={sendByError ? `${uid}-send-by-error` : undefined}
            onChange={(next) => {
              setSendBy(next);
              setErrors((x) => ({ ...x, sendBy: undefined }));
              submit.clearField("sendBy");
            }}
          />
          <FieldMessage id={`${uid}-send-by-error`} text={sendByError} />
        </Field>
        <p className="text-sm text-muted-foreground">
          {describeDocumentSchedule(schedule, canSeeReminders)}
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
          <Button type="submit" disabled={submit.pending || !canAsk}>
            {submit.pending ? "Sending…" : "Send"}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

/** Loads the work (its version, who would be asked, any open request) and shows the form. */
function Loader({
  workId,
  setBusy,
  onClose,
}: {
  workId: string;
  setBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const { data, error, isFetching, refetch } = useGetServiceCycleQuery(workId);
  if (!data) {
    if (error) {
      const gone =
        isApiError(error) && (error.status === 404 || error.status === 400);
      return (
        <>
          <DialogHeader>
            <DialogTitle>Ask the client for documents</DialogTitle>
            <DialogDescription>
              {gone
                ? "This work is not available."
                : "The work could not be loaded."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="max-md:[&_button]:h-11">
            <Button type="button" variant="outline" onClick={onClose}>
              Close
            </Button>
            {gone ? null : (
              <Button
                type="button"
                disabled={isFetching}
                onClick={() => void refetch()}
              >
                Retry
              </Button>
            )}
          </DialogFooter>
        </>
      );
    }
    return (
      <>
        <DialogHeader>
          <DialogTitle>Ask the client for documents</DialogTitle>
          <DialogDescription>Loading the work…</DialogDescription>
        </DialogHeader>
        <div aria-busy="true" aria-label="Loading work" className="grid gap-3">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </>
    );
  }
  return <Form work={data} setBusy={setBusy} onClose={onClose} />;
}

/**
 * "Ask the client for documents" (and "Ask again"): what is needed, an optional send-by date and who
 * it goes to. The work is read when the dialog opens, so it works from the work sheet, the card
 * menu and the "Ask the client" button of the move toast alike. Sending moves the work to Waiting
 * for documents and emails the client; the toast says whether the email went.
 */
export function AskForDocumentsDialog({
  open,
  session,
  workId,
  onClose,
  onExited,
}: {
  open: boolean;
  session: number;
  /** The work to ask about; keep it set until `onExited`. */
  workId: string | null;
  onClose: () => void;
  onExited: () => void;
}) {
  return (
    <ServiceDialogShell open={open} onClose={onClose} onExited={onExited}>
      {(setBusy) =>
        workId ? (
          <Loader
            key={session}
            workId={workId}
            setBusy={setBusy}
            onClose={onClose}
          />
        ) : null
      }
    </ServiceDialogShell>
  );
}
