"use client";

import { useState } from "react";
import { toast } from "sonner";
import { HugeiconsIcon } from "@hugeicons/react";
import { Mail01Icon } from "@hugeicons/core-free-icons";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import { isApiError } from "@/lib/api-error";
import { companyParts, formatClock, shortDay } from "@/lib/company-time";
import {
  DOCUMENT_EMAIL_STATE_TEXT,
  documentEmailOutcome,
  hasOpenDocumentRequest,
} from "@/lib/document-requests";
import { useAppDispatch } from "@/store";
import { baseApi } from "@/store/api/baseApi";
import {
  useSendDocumentRequestAgainMutation,
  useStopDocumentRequestMutation,
} from "@/store/api/clientServicesApi";
import type { ServiceWorkDetail } from "@/types";

/**
 * "Documents from the client" on the work sheet: what was asked, by whom and when, the email's
 * state and the next reminder, with Ask again, Send again and Stop reminders as the server allows
 * (`documentRequest.actions`), or the Ask the client for documents button when nothing is open.
 * The dialog itself belongs to the caller (`onAsk`).
 */
export function WorkDocumentRequest({
  work,
  onAsk,
}: {
  work: ServiceWorkDetail;
  onAsk: () => void;
}) {
  const dispatch = useAppDispatch();
  const zone = useCompanyTimeZone();
  const today = useCompanyToday();
  const [sendAgain, { isLoading: sending }] =
    useSendDocumentRequestAgainMutation();
  const [stop, { isLoading: stopping }] = useStopDocumentRequestMutation();
  const [confirmStop, setConfirmStop] = useState(false);
  const [failure, setFailure] = useState<{
    message: string;
    stale: boolean;
  } | null>(null);

  const request = work.documentRequest;
  const day = (at: string) => shortDay(companyParts(at, zone).date, today);
  const busy = sending || stopping;

  function fail(caught: unknown) {
    if (isApiError(caught)) {
      setFailure({
        message: caught.message,
        stale: caught.status === 412 || caught.status === 428,
      });
    } else {
      setFailure({ message: "Something went wrong. Try again.", stale: false });
    }
  }

  async function onSendAgain() {
    if (busy) return;
    setFailure(null);
    try {
      const saved = await sendAgain({
        id: work.id,
        version: work.updatedAt,
      }).unwrap();
      const outcome = documentEmailOutcome(saved.documentRequest);
      if (outcome.ok) toast.success(outcome.text);
      else toast.warning(outcome.text);
    } catch (caught) {
      fail(caught);
    }
  }

  async function onStop() {
    if (busy) return;
    setFailure(null);
    try {
      await stop({ id: work.id, version: work.updatedAt }).unwrap();
      toast.success("Reminders stopped");
      setConfirmStop(false);
    } catch (caught) {
      setConfirmStop(false);
      fail(caught);
    }
  }

  const askButton = work.actions.ask ? (
    <Button
      type="button"
      variant="outline"
      className="max-md:h-11"
      onClick={onAsk}
    >
      <HugeiconsIcon icon={Mail01Icon} strokeWidth={2} data-icon="inline-start" />
      Ask the client for documents
    </Button>
  ) : null;

  let body: React.ReactNode;
  if (!request) {
    body = (
      <>
        <p className="text-sm text-muted-foreground">
          The client has not been asked for documents for this work.
        </p>
        {askButton ? <div>{askButton}</div> : null}
      </>
    );
  } else if (!hasOpenDocumentRequest(request)) {
    body = (
      <>
        <p className="text-sm text-muted-foreground">
          Asked on {day(request.requestedAt)} ·{" "}
          {request.closeReason === "STOPPED"
            ? "Reminders stopped"
            : request.closeReason === "REPLACED"
              ? "Replaced by a newer request"
              : "Closed when the work moved on"}
        </p>
        {askButton ? <div>{askButton}</div> : null}
      </>
    );
  } else {
    const emailState = request.email.state;
    const { actions } = request;
    body = (
      <>
        <p className="text-sm text-muted-foreground">
          Asked on {day(request.requestedAt)} by {request.requestedBy.name}
        </p>
        <p className="text-sm whitespace-pre-wrap wrap-anywhere">
          {request.message}
        </p>
        {request.sendBy ? (
          <p className="text-sm">
            Please send by{" "}
            <time dateTime={request.sendBy}>{day(request.sendBy)}</time>
          </p>
        ) : null}
        {emailState !== "SENT" ? (
          <p className="text-sm text-muted-foreground" role="status">
            {DOCUMENT_EMAIL_STATE_TEXT[emailState]}
          </p>
        ) : null}
        {request.nextReminderAt ? (
          <p className="text-sm text-muted-foreground">
            Next reminder {day(request.nextReminderAt)},{" "}
            {formatClock(request.nextReminderAt, zone)}
          </p>
        ) : null}
        {actions.askAgain || actions.sendAgain || actions.stop ? (
          <ButtonGroup aria-label="Document request">
            {actions.askAgain && work.actions.ask ? (
              <Button
                type="button"
                variant="outline"
                className="max-md:h-11"
                disabled={busy}
                onClick={onAsk}
              >
                Ask again
              </Button>
            ) : null}
            {actions.sendAgain ? (
              <Button
                type="button"
                variant="outline"
                className="max-md:h-11"
                disabled={busy}
                onClick={() => void onSendAgain()}
              >
                {sending ? "Sending…" : "Send again"}
              </Button>
            ) : null}
            {actions.stop ? (
              <Button
                type="button"
                variant="outline"
                className="max-md:h-11"
                disabled={busy}
                onClick={() => setConfirmStop(true)}
              >
                Stop reminders
              </Button>
            ) : null}
          </ButtonGroup>
        ) : null}
      </>
    );
  }

  return (
    <section aria-label="Documents from the client" className="grid gap-2">
      <h3 className="text-sm font-medium">Documents from the client</h3>
      {body}
      <div aria-live="polite">
        {failure ? (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-wrap items-center gap-3">
              {failure.stale ? "Someone changed this. Reload." : failure.message}
              {failure.stale ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="max-md:h-11"
                  onClick={() => {
                    dispatch(baseApi.util.invalidateTags(["ServiceCycle"]));
                    setFailure(null);
                  }}
                >
                  Reload
                </Button>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}
      </div>

      <AlertDialog
        open={confirmStop}
        onOpenChange={(next) => {
          if (!next && !stopping) setConfirmStop(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Stop reminding the client?</AlertDialogTitle>
            <AlertDialogDescription>
              The work stays in Waiting for documents.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="max-md:[&_button]:h-11">
            <Button
              type="button"
              variant="outline"
              disabled={stopping}
              onClick={() => setConfirmStop(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={stopping}
              onClick={() => void onStop()}
            >
              {stopping ? "Stopping…" : "Stop reminders"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
