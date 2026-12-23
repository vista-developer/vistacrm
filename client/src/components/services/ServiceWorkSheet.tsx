"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { skipToken } from "@reduxjs/toolkit/query";
import { toast } from "sonner";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Mail01Icon,
} from "@hugeicons/core-free-icons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Detail } from "@/components/common/DetailFields";
import { RecordFileDrop } from "@/components/files/RecordFileDrop";
import { RecordFiles } from "@/components/files/RecordFiles";
import { ClientEmailRows } from "@/components/common/ClientEmailRows";
import { OptionSelect } from "@/components/common/OptionSelect";
import { AskForDocumentsDialog } from "@/components/services/AskForDocumentsDialog";
import { ChangeDueDateDialog } from "@/components/services/ChangeDueDateDialog";
import { FinishWorkDialog } from "@/components/services/FinishWorkDialog";
import { ReassignWorkDialog } from "@/components/services/ReassignWorkDialog";
import { ServiceAssignee } from "@/components/services/ServiceAssignee";
import { ServiceCycleStatusBadge } from "@/components/services/ServiceCycleStatusBadge";
import { ServiceDueBadge } from "@/components/services/ServiceDueBadge";
import { ServiceWorkHistory } from "@/components/services/ServiceWorkHistory";
import { SkipWorkDialog } from "@/components/services/SkipWorkDialog";
import { WorkDocumentRequest } from "@/components/services/WorkDocumentRequest";
import { workTitle } from "@/components/services/service-work-text";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { useMoveServiceWork } from "@/hooks/useMoveServiceWork";
import { usePermission } from "@/hooks/usePermission";
import { usePollWhileVisible } from "@/hooks/usePollWhileVisible";
import { useRecordFiles } from "@/hooks/useRecordFiles";
import { isApiError } from "@/lib/api-error";
import { BILLING_INTERVAL_LABEL } from "@/lib/deals";
import { shortDay } from "@/lib/engagements";
import {
  CLIENT_SERVICE_STATUS_LABEL,
  NO_CLIENT_ACCESS,
  SERVICE_CYCLE_STATUSES,
  SERVICE_CYCLE_STATUS_LABEL,
  servicePeriodLabel,
} from "@/lib/service-work";
import { useAppDispatch } from "@/store";
import { baseApi } from "@/store/api/baseApi";
import {
  useGetServiceCycleQuery,
  useUpdateServiceCycleMutation,
} from "@/store/api/clientServicesApi";
import type { ServiceCycleStatus, ServiceWorkDetail } from "@/types";

const DOCUMENT_POLL_MS = 10_000;
const DOCUMENT_POLL_LIMIT_MS = 120_000;
const NOTE_MAX = 2000;
const REFERENCE_MAX = 100;
const STATUS_OPTIONS = SERVICE_CYCLE_STATUSES.map((value) => ({
  value,
  label: SERVICE_CYCLE_STATUS_LABEL[value],
}));

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="grid gap-2">
      <h3 className="text-sm font-medium">{title}</h3>
      {children}
    </section>
  );
}

/** Reference number and note: each saved on its own, with its own error. */
function WorkNotes({ work }: { work: ServiceWorkDetail }) {
  const uid = useId();
  const dispatch = useAppDispatch();
  const [update, { isLoading }] = useUpdateServiceCycleMutation();
  const [reference, setReference] = useState(work.referenceNumber ?? "");
  const [note, setNote] = useState(work.note ?? "");
  const [failure, setFailure] = useState<{
    message: string;
    stale: boolean;
  } | null>(null);
  const canEdit = work.actions.move;

  async function save(
    body: { referenceNumber: string | null } | { note: string | null },
    done: string,
  ) {
    if (isLoading) return;
    setFailure(null);
    try {
      await update({ id: work.id, version: work.updatedAt, body }).unwrap();
      toast.success(done);
    } catch (caught) {
      if (isApiError(caught)) {
        setFailure({
          message: caught.fieldErrors
            ? Object.values(caught.fieldErrors).flat().join(" ")
            : caught.message,
          stale: caught.status === 412 || caught.status === 428,
        });
      } else {
        setFailure({ message: "Something went wrong. Try again.", stale: false });
      }
    }
  }

  const referenceDirty = reference.trim() !== (work.referenceNumber ?? "");
  const noteDirty = note.trim() !== (work.note ?? "");
  return (
    <>
      <Section title="Reference number">
        <div className="flex items-start gap-2">
          <Input
            id={`${uid}-reference`}
            aria-label="Reference number"
            autoComplete="off"
            maxLength={REFERENCE_MAX}
            value={reference}
            readOnly={!canEdit}
            placeholder={canEdit ? "For example the filing acknowledgement" : "None"}
            onChange={(e) => setReference(e.target.value)}
          />
          {canEdit ? (
            <Button
              type="button"
              variant="outline"
              className="max-md:h-11"
              disabled={!referenceDirty || isLoading}
              onClick={() =>
                void save(
                  { referenceNumber: reference.trim() || null },
                  "Reference number saved",
                )
              }
            >
              Save
            </Button>
          ) : null}
        </div>
      </Section>
      <Section title="Note">
        <Textarea
          id={`${uid}-note`}
          aria-label="Note"
          rows={4}
          maxLength={NOTE_MAX}
          value={note}
          readOnly={!canEdit}
          placeholder={canEdit ? "Anything the team should know" : "No note"}
          onChange={(e) => setNote(e.target.value)}
        />
        {canEdit ? (
          <div>
            <Button
              type="button"
              variant="outline"
              className="max-md:h-11"
              disabled={!noteDirty || isLoading}
              onClick={() =>
                void save({ note: note.trim() || null }, "Note saved")
              }
            >
              {isLoading ? "Saving…" : "Save note"}
            </Button>
          </div>
        ) : null}
      </Section>
      <div aria-live="polite">
        {failure ? (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-wrap items-center gap-3">
              {failure.message}
              {failure.stale ? (
                <Button
                  type="button"
                  size="sm"
                  className="max-md:h-11"
                  variant="secondary"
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
    </>
  );
}

/**
 * The Files card of one piece of work, the same card the CRM records use. Listing and download need
 * Client services view (the sheet itself); upload needs edit on this work. Rename and delete follow
 * each file's own `actions` from the server. The gating is this one line.
 */
function WorkFiles({ work }: { work: ServiceWorkDetail }) {
  const canEdit = usePermission("CLIENT_SERVICES", "edit");
  const canUpload = canEdit && work.actions.move;
  const files = useRecordFiles({
    entity: "SERVICE_CYCLES",
    id: work.id,
    canUpload,
  });
  return (
    <RecordFileDrop files={files}>
      <RecordFiles />
    </RecordFileDrop>
  );
}

function Body({ workId, onClose }: { workId: string; onClose: () => void }) {
  const { data, error, isLoading, isFetching, refetch } =
    useGetServiceCycleQuery(workId);
  const move = useMoveServiceWork();
  const finish = useExitableDialog<true>();
  const skip = useExitableDialog<true>();
  const reassign = useExitableDialog<true>();
  const due = useExitableDialog<true>();
  const askDialog = useExitableDialog<true>();
  const { hide: hideFinish } = finish;
  const { hide: hideSkip } = skip;
  const { hide: hideReassign } = reassign;
  const { hide: hideDue } = due;
  const { hide: hideAsk } = askDialog;
  useEffect(
    () => () => {
      hideFinish();
      hideSkip();
      hideReassign();
      hideDue();
      hideAsk();
    },
    [hideFinish, hideSkip, hideReassign, hideDue, hideAsk],
  );

  // Just asked: the planned reminders appear a moment later, so look again for a while.
  const request = data?.documentRequest ?? null;
  usePollWhileVisible({
    active:
      request !== null &&
      !request.closedAt &&
      request.email.state === "SENT" &&
      request.nextReminderAt === null,
    intervalMs: DOCUMENT_POLL_MS,
    limitMs: DOCUMENT_POLL_LIMIT_MS,
    onTick: () => void refetch(),
  });

  if (isLoading) {
    return (
      <div aria-busy="true" aria-label="Loading work" className="grid gap-3 p-4">
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }
  if (!data) {
    const gone =
      isApiError(error) && (error.status === 404 || error.status === 400);
    return (
      <div className="grid justify-items-start gap-3 p-4">
        <Alert variant="destructive">
          <AlertDescription>
            {gone
              ? "This work is not available."
              : "The work could not be loaded."}
          </AlertDescription>
        </Alert>
        {gone ? (
          <Button type="button" variant="outline" onClick={onClose} className="max-md:h-11">
            Close
          </Button>
        ) : (
          <Button
            className="max-md:h-11"
            type="button"
            variant="outline"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            Retry
          </Button>
        )}
      </div>
    );
  }

  const work = data;
  const open = work.status !== "DONE" && work.status !== "SKIPPED";

  function chooseStatus(next: string) {
    const status = SERVICE_CYCLE_STATUSES.find((s) => s === next);
    if (!status || status === work.status) return;
    if (status === "DONE") finish.show(true);
    else if (status === "SKIPPED") skip.show(true);
    else void move(work, { status }, { onAsk: () => askDialog.show(true) });
  }

  const changeStatus: ServiceCycleStatus = work.status;
  return (
    <div className="grid min-w-0 gap-5 overflow-y-auto p-4 pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <ServiceCycleStatusBadge status={work.status} />
        <ServiceDueBadge
          dueDate={work.dueDate}
          overdue={work.overdue}
          status={work.status}
        />
        {work.serviceStatus === "PAUSED" || work.serviceStatus === "ENDED" ? (
          <span className="text-xs text-muted-foreground">
            Service {CLIENT_SERVICE_STATUS_LABEL[work.serviceStatus].toLowerCase()}
          </span>
        ) : null}
      </div>

      {(work.actions.move && open) || work.actions.ask ? (
        <ButtonGroup aria-label="Finish this work">
          {work.actions.move && open ? (
            <>
              <Button
                type="button"
                className="max-md:h-11"
                onClick={() => finish.show(true)}
              >
                <HugeiconsIcon
                  icon={CheckmarkCircle02Icon}
                  strokeWidth={2}
                  data-icon="inline-start"
                />
                Mark done
              </Button>
              <Button
                type="button"
                variant="outline"
                className="max-md:h-11"
                onClick={() => skip.show(true)}
              >
                <HugeiconsIcon
                  icon={CancelCircleIcon}
                  strokeWidth={2}
                  data-icon="inline-start"
                />
                Skip
              </Button>
            </>
          ) : null}
          {work.actions.ask ? (
            <Button
              type="button"
              variant="outline"
              className="max-md:h-11"
              onClick={() => askDialog.show(true)}
            >
              <HugeiconsIcon
                icon={Mail01Icon}
                strokeWidth={2}
                data-icon="inline-start"
              />
              Ask the client
            </Button>
          ) : null}
        </ButtonGroup>
      ) : null}

      <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
        <Detail label="Client">
          {work.client.name ? (
            <Link
              href={`/clients/${work.client.id}`}
              className="underline-offset-4 hover:underline wrap-anywhere"
            >
              {work.client.name}
            </Link>
          ) : (
            <span className="text-muted-foreground italic">
              {NO_CLIENT_ACCESS}
            </span>
          )}
        </Detail>
        <Detail label="Period">
          {servicePeriodLabel(work.periodStart, work.periodEnd)}
          <span className="block text-xs text-muted-foreground">
            {BILLING_INTERVAL_LABEL[work.frequency]}
          </span>
        </Detail>
        <Detail label="Due">
          <span className="flex flex-wrap items-center gap-2">
            <time dateTime={work.dueDate}>{shortDay(work.dueDate)}</time>
            {work.actions.changeDue && open ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="max-md:h-11"
                onClick={() => due.show(true)}
              >
                Change
              </Button>
            ) : null}
          </span>
          {work.dueSetByHand ? (
            <span className="block text-xs text-muted-foreground">
              Set by hand
            </span>
          ) : null}
        </Detail>
        <Detail label="Who does it">
          <span className="flex flex-wrap items-center gap-2">
            <ServiceAssignee person={work.assignee} className="text-sm" />
            {work.actions.assign ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="max-md:h-11"
                onClick={() => reassign.show(true)}
              >
                Reassign
              </Button>
            ) : null}
          </span>
        </Detail>
        {work.status === "DONE" ? (
          <Detail label="Done">
            {work.completedOn ? (
              <time dateTime={work.completedOn}>{shortDay(work.completedOn)}</time>
            ) : null}
            {work.completedBy ? (
              <span className="block text-xs text-muted-foreground">
                by {work.completedBy.name}
              </span>
            ) : null}
          </Detail>
        ) : null}
        {work.status === "SKIPPED" ? (
          <Detail label="Skipped because">
            <span className="wrap-anywhere">{work.skipReason}</span>
          </Detail>
        ) : null}
      </dl>

      {work.actions.move ? (
        <div className="grid gap-1.5">
          <label htmlFor="service-work-status" className="text-sm font-medium">
            Status
          </label>
          <OptionSelect
            id="service-work-status"
            value={changeStatus}
            options={STATUS_OPTIONS}
            onChange={chooseStatus}
          />
          <p className="text-xs text-muted-foreground">
            Done asks for the date and a reference number. Skip asks why.
          </p>
        </div>
      ) : null}

      {work.documentRequest || work.actions.ask ? (
        <WorkDocumentRequest work={work} onAsk={() => askDialog.show(true)} />
      ) : null}

      {work.documentRequest || work.clientEmails.length > 0 ? (
        <Section title="Emails to the client">
          <ClientEmailRows
            rows={work.clientEmails}
            emptyText="The client has not been emailed about this work."
          />
        </Section>
      ) : null}

      <WorkNotes key={work.id} work={work} />

      <WorkFiles key={work.id} work={work} />

      <Section title="History">
        <ServiceWorkHistory id={work.id} />
      </Section>

      <FinishWorkDialog
        open={finish.open}
        session={finish.session}
        work={finish.value ? work : null}
        onClose={finish.hide}
        onExited={finish.clear}
      />
      <SkipWorkDialog
        open={skip.open}
        session={skip.session}
        work={skip.value ? work : null}
        onClose={skip.hide}
        onExited={skip.clear}
      />
      <ChangeDueDateDialog
        open={due.open}
        session={due.session}
        work={due.value ? work : null}
        onClose={due.hide}
        onExited={due.clear}
      />
      <ReassignWorkDialog
        open={reassign.open}
        session={reassign.session}
        target={reassign.value ? { kind: "work", work } : null}
        onClose={reassign.hide}
        onExited={reassign.clear}
      />
      <AskForDocumentsDialog
        open={askDialog.open}
        session={askDialog.session}
        workId={askDialog.value ? work.id : null}
        onClose={askDialog.hide}
        onExited={askDialog.clear}
      />
    </div>
  );
}

/**
 * The side sheet of one piece of work: status, due date, who does it, reference number, note and
 * history, with the actions the server allows (`actions`). Opens from a card, a row or a link such
 * as `/services?work=<id>`. Skeleton while loading; "This work is not available" for a 404.
 */
export function ServiceWorkSheet({
  workId,
  onClose,
}: {
  /** The open work, or null when closed. */
  workId: string | null;
  onClose: () => void;
}) {
  const { data } = useGetServiceCycleQuery(workId ?? skipToken);
  return (
    <Sheet
      open={workId !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent className="w-full data-[side=right]:w-full data-[side=right]:sm:max-w-2xl motion-reduce:transition-none motion-reduce:duration-0">
        <SheetHeader className="pe-12">
          <SheetTitle>{data ? workTitle(data) : "Service work"}</SheetTitle>
          <SheetDescription>
            {data
              ? `For ${data.client.name ?? NO_CLIENT_ACCESS}`
              : "Status, due date, note and history."}
          </SheetDescription>
        </SheetHeader>
        {workId ? <Body key={workId} workId={workId} onClose={onClose} /> : null}
      </SheetContent>
    </Sheet>
  );
}
