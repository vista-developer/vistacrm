"use client";

import { Activity, useEffect, useRef, useState, type DragEvent } from "react";
import { skipToken } from "@reduxjs/toolkit/query";
import { toast } from "sonner";
import { BackButton } from "@/components/common/BackButton";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { ConvertLeadDialog } from "@/components/leads/ConvertLeadDialog";
import { ArchiveLeadDialog } from "@/components/leads/ArchiveLeadDialog";
import { RecordActivity } from "@/components/activities/RecordActivity";
import { RecordNotes } from "@/components/activities/RecordNotes";
import { RecordFollowUps } from "@/components/follow-ups/RecordFollowUps";
import { LeadMobileActions } from "@/components/leads/LeadContactActions";
import { LeadFiles } from "@/components/leads/LeadFiles";
import {
  LeadFormSheet,
  type LeadFormField,
} from "@/components/leads/LeadFormSheet";
import { LeadHeader } from "@/components/leads/LeadHeader";
import { LeadNeeds } from "@/components/leads/LeadNeeds";
import { UndoConversionDialog } from "@/components/leads/UndoConversionDialog";
import { UnqualifyLeadDialog } from "@/components/leads/UnqualifyLeadDialog";
import { ReassignDialog } from "@/components/ownership/ReassignDialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useChangeLeadStatus } from "@/hooks/useChangeLeadStatus";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { useLeadFiles } from "@/hooks/useLeadFiles";
import { usePermission } from "@/hooks/usePermission";
import { useRecordFollowUps } from "@/hooks/useRecordFollowUps";
import { useStartFollowUpPlan } from "@/hooks/useStartFollowUpPlan";
import { useUnarchiveLead } from "@/hooks/useUnarchiveLead";
import { isApiError } from "@/lib/api-error";
import { ACCEPT_ATTRIBUTE } from "@/lib/attachments";
import { firstOpen, followUpHint } from "@/lib/follow-ups";
import {
  leadNextStep,
  type LeadClosedStatus,
  type LeadPathStatus,
} from "@/lib/leads";
import { useListReturnUrl } from "@/lib/list-return";
import { ownerSnapshot, type ReassignSnapshot } from "@/lib/ownership";
import { useGetTimelineInfiniteQuery } from "@/store/api/activitiesApi";
import { useGetLeadQuery } from "@/store/api/leadsApi";
import type { LeadDetail, LeadUnqualifiedReason } from "@/types";

export function LeadDetailView({ id }: { id: string }) {
  const back = useListReturnUrl("/leads");
  const [tab, setTab] = useState<"overview" | "activity">("overview");
  const {
    currentData: lead,
    error,
    isLoading,
    isFetching,
    refetch,
  } = useGetLeadQuery(id);
  const missing =
    isApiError(error) && (error.status === 404 || error.status === 400);
  // Owned here, not in the hidden Overview, so queued uploads survive a tab switch.
  const files = useLeadFiles(id, lead?.actions.addFile ?? false);
  return (
    <Tabs
      value={tab}
      onValueChange={(value) =>
        setTab(value === "activity" ? "activity" : "overview")
      }
      className="min-w-0 gap-3"
    >
      <div className="flex items-center justify-between gap-3">
        <BackButton href={back} label="Leads" />
        {lead && !missing && (
          <TabsList aria-label="Lead details">
            <TabsTrigger value="overview" className="px-3">
              Overview
            </TabsTrigger>
            <TabsTrigger value="activity" className="px-3">
              Activity
            </TabsTrigger>
          </TabsList>
        )}
      </div>
      {isLoading || (!error && !lead) ? (
        <div
          className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]"
          aria-busy="true"
          aria-label="Loading lead"
        >
          <Skeleton className="h-56 w-full lg:col-span-2" />
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : !lead || missing ? (
        <ContentSurface className="grid justify-items-start gap-3">
          <Alert variant="destructive">
            <AlertTitle>
              {missing ? "Lead not found" : "Lead could not be loaded"}
            </AlertTitle>
            <AlertDescription>
              {missing
                ? "It may have been removed, or you may not have access to it."
                : "Something went wrong. Try again."}
            </AlertDescription>
          </Alert>
          {!missing && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              Retry
            </Button>
          )}
        </ContentSurface>
      ) : (
        <>
          {error && (
            <Alert variant="destructive">
              <AlertDescription>
                Could not refresh the lead.{" "}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void refetch()}
                >
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          )}
          <TabsContent value="overview" keepMounted>
            <Activity mode={tab === "overview" ? "visible" : "hidden"}>
              <LeadWorkspace key={lead.id} lead={lead} files={files} />
            </Activity>
          </TabsContent>
          <TabsContent value="activity">
            <ContentSurface>
              <RecordActivity
                entity="LEADS"
                id={lead.id}
                recordName={lead.name}
              />
            </ContentSurface>
          </TabsContent>
        </>
      )}
    </Tabs>
  );
}

function LeadWorkspace({
  lead,
  files,
}: {
  lead: LeadDetail;
  files: ReturnType<typeof useLeadFiles>;
}) {
  const canReadNotes = usePermission("ACTIVITIES", "view");
  const canViewAccounts = usePermission("ACCOUNTS", "view");
  const canViewContacts = usePermission("CONTACTS", "view");
  const canConvert =
    lead.status === "QUALIFIED" &&
    lead.actions.edit &&
    canViewAccounts &&
    canViewContacts;
  const canCreateActivity = usePermission("ACTIVITIES", "create");
  const showNote = canReadNotes && canCreateActivity && lead.actions.addNote;
  const { data: timeline } = useGetTimelineInfiniteQuery(
    canReadNotes
      ? { entity: "LEADS", id: lead.id, show: "ACTIVITIES" }
      : skipToken,
    { refetchOnMountOrArgChange: true },
  );
  const last = timeline?.pages[0]?.items.find(
    (item) => item.kind === "ACTIVITY",
  );
  const canViewFollowUps = usePermission("TASKS", "view");
  const timeZone = useCompanyTimeZone();
  const today = useCompanyToday();
  // The same request as the follow-ups card, so the hint and the card never disagree.
  const { data: followUps } = useRecordFollowUps("LEADS", lead.id, {
    skip: !canViewFollowUps,
  });
  const nextFollowUp = firstOpen([
    ...(followUps?.plan?.steps ?? []),
    ...(followUps?.items ?? []),
  ]);
  const hint = leadNextStep(
    lead.status,
    last
      ? { type: last.type, authorName: last.author.name, at: last.at }
      : null,
    nextFollowUp ? followUpHint(nextFollowUp, timeZone, today) : null,
  );
  const { start: startPlan, isStarting } = useStartFollowUpPlan(lead.id);
  const fileInput = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const dragLevel = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const statusLock = useRef(false);
  const changeStatus = useChangeLeadStatus();
  const { unarchive, isLoading: unarchiving } = useUnarchiveLead();
  const edit = useExitableDialog<{ focusField?: LeadFormField }>();
  const [converting, setConverting] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const archive = useExitableDialog<LeadDetail>();
  const unqualify = useExitableDialog<{
    lead: LeadDetail;
    to: LeadClosedStatus;
    reason?: LeadUnqualifiedReason;
  }>();
  const reassign = useExitableDialog<ReassignSnapshot>();
  const { hide: hideEdit } = edit;
  const { hide: hideArchive } = archive;
  const { hide: hideReassign } = reassign;
  const { hide: hideUnqualify } = unqualify;

  useEffect(() => {
    const protect = (event: globalThis.DragEvent) => {
      if (
        event.dataTransfer?.types.includes("Files") ||
        event.dataTransfer?.files.length
      )
        event.preventDefault();
      if (event.type === "drop") {
        setDragging(false);
        dragLevel.current = 0;
      }
    };
    window.addEventListener("dragover", protect);
    window.addEventListener("drop", protect);
    return () => {
      window.removeEventListener("dragover", protect);
      window.removeEventListener("drop", protect);
      hideEdit();
      setConverting(false);
      setUndoing(false);
      hideArchive();
      hideReassign();
      hideUnqualify();
      toast.dismiss("lead-first-contact");
      setDragging(false);
      dragLevel.current = 0;
    };
  }, [hideEdit, hideArchive, hideReassign, hideUnqualify]);

  async function saveStatus(
    status: LeadPathStatus,
    expected?: "NEW",
  ) {
    if (statusLock.current || status === lead.status) return;
    statusLock.current = true;
    setStatusBusy(true);
    try {
      await changeStatus(lead, { status }, { expect: expected });
    } finally {
      statusLock.current = false;
      setStatusBusy(false);
    }
  }

  function afterContact() {
    if (lead.status === "NEW" && lead.actions.edit) {
      toast("Contact started", {
        id: "lead-first-contact",
        action: {
          label: "Mark as Attempted to contact",
          onClick: () => void saveStatus("ATC", "NEW"),
        },
      });
    }
  }

  function enter(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    if (lead.actions.addFile) {
      dragLevel.current++;
      setDragging(true);
    }
  }

  function leave(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    dragLevel.current = Math.max(0, dragLevel.current - 1);
    if (dragLevel.current === 0) setDragging(false);
  }

  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    dragLevel.current = 0;
    setDragging(false);
    if (lead.actions.addFile)
      files.addFiles(Array.from(event.dataTransfer.files));
  }

  const openUpload = lead.actions.addFile
    ? () => fileInput.current?.click()
    : undefined;
  return (
    <div
      className="relative flex min-w-0 flex-col gap-4 pb-16 md:pb-0"
      onDragEnter={enter}
      onDragLeave={leave}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("Files")) {
          event.preventDefault();
          event.dataTransfer.dropEffect = lead.actions.addFile
            ? "copy"
            : "none";
        }
      }}
      onDrop={drop}
    >
      <LeadHeader
        lead={lead}
        hint={hint}
        statusBusy={statusBusy}
        unarchiving={unarchiving}
        onStartPlan={
          followUps?.plan?.actions.start && !isStarting
            ? () => void startPlan()
            : undefined
        }
        onEdit={(focusField) => edit.show({ focusField })}
        onConvert={canConvert ? () => setConverting(true) : undefined}
        onReassign={() => reassign.show(ownerSnapshot("LEADS", [lead]))}
        onUndoConversion={() => setUndoing(true)}
        onArchive={() => archive.show(lead)}
        onUnarchive={() => void unarchive(lead)}
        onContact={afterContact}
        onChangeStatus={(status) => void saveStatus(status)}
        onUnqualify={(to) => unqualify.show({ lead, to })}
      />
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <LeadNeeds
          lead={lead}
          onEdit={() => edit.show({ focusField: "requirement" })}
        />
        <div className="grid min-w-0 gap-4">
          {canViewFollowUps && (
            <RecordFollowUps
              entity="LEADS"
              recordId={lead.id}
              recordName={lead.name}
              ownerId={lead.owner.id}
              canEdit={lead.actions.edit}
              onUnreachable={() =>
                unqualify.show({
                  lead,
                  to: "UNQUALIFIED",
                  reason: "UNREACHABLE",
                })
              }
            />
          )}
          {canReadNotes && (
            <RecordNotes
              entity="LEADS"
              recordId={lead.id}
              recordName={lead.name}
              canAdd={showNote}
              onAttach={openUpload}
              noteRef={noteRef}
            />
          )}
          <LeadFiles leadId={lead.id} files={files} onUpload={openUpload} />
        </div>
      </div>
      <input
        type="file"
        ref={fileInput}
        className="hidden"
        tabIndex={-1}
        accept={ACCEPT_ATTRIBUTE}
        multiple
        onChange={(event) => {
          files.addFiles(Array.from(event.currentTarget.files ?? []));
          event.currentTarget.value = "";
        }}
      />
      {dragging && (
        <div
          className="pointer-events-none fixed inset-4 z-40 grid place-items-center rounded-2xl border-2 border-dashed border-primary"
          aria-hidden="true"
        >
          <p className="rounded-lg bg-background px-5 py-3 text-lg font-semibold shadow-sm">
            Drop to attach
          </p>
        </div>
      )}
      <LeadMobileActions
        lead={lead}
        onContact={afterContact}
        noteRef={noteRef}
        showNote={showNote}
      />
      {converting && (
        <ConvertLeadDialog
          lead={lead}
          open={converting}
          onClose={() => setConverting(false)}
        />
      )}
      {undoing && (
        <UndoConversionDialog
          lead={lead}
          open={undoing}
          onClose={() => setUndoing(false)}
        />
      )}
      <LeadFormSheet
        open={edit.open}
        session={edit.session}
        openedAt={edit.openedAt}
        leadId={lead.id}
        focusField={edit.value?.focusField}
        onClose={edit.hide}
        onExited={edit.clear}
      />
      <ArchiveLeadDialog
        open={archive.open}
        lead={archive.value}
        onClose={archive.hide}
        onExited={archive.clear}
      />
      <ReassignDialog dialog={reassign} />
      <UnqualifyLeadDialog
        open={unqualify.open}
        session={unqualify.session}
        lead={unqualify.value?.lead ?? null}
        to={unqualify.value?.to ?? "UNQUALIFIED"}
        initialReason={unqualify.value?.reason}
        onClose={unqualify.hide}
        onExited={unqualify.clear}
      />
    </div>
  );
}
