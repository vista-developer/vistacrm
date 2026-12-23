"use client";

import { Activity, useEffect, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Archive02Icon,
  Edit02Icon,
  UserSwitchIcon,
} from "@hugeicons/core-free-icons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { TagBadge } from "@/components/common/TagBadge";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BackButton } from "@/components/common/BackButton";
import { Detail, DetailList, NotSet } from "@/components/common/DetailFields";
import { ArchiveContactDialog } from "@/components/contacts/ArchiveContactDialog";
import { ContactFormSheet } from "@/components/contacts/ContactFormSheet";
import { ContactRoleBadges } from "@/components/contacts/ContactRoleBadges";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { ReassignDialog } from "@/components/ownership/ReassignDialog";
import { ownerSnapshot, type ReassignSnapshot } from "@/lib/ownership";
import { ConvertedLeadRecords } from "@/components/leads/ConvertedLeadRecords";
import { useListLeadConversionsQuery } from "@/store/api/leadConversionApi";
import { usePermission } from "@/hooks/usePermission";
import { RecordActivity } from "@/components/activities/RecordActivity";
import { RecordNotes } from "@/components/activities/RecordNotes";
import { RecordFollowUps } from "@/components/follow-ups/RecordFollowUps";
import { RecordFileDrop } from "@/components/files/RecordFileDrop";
import { RecordFiles } from "@/components/files/RecordFiles";
import { useRecordFiles } from "@/hooks/useRecordFiles";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { useUnarchiveContact } from "@/hooks/useUnarchiveContact";
import { isApiError } from "@/lib/api-error";
import { useListReturnUrl } from "@/lib/list-return";
import { useGetContactQuery } from "@/store/api/contactsApi";
import type { ContactDetail } from "@/types";

function Overview({ contact }: { contact: ContactDetail }) {
  return (
    <div className="flex flex-col gap-8">
      <DetailList title="Contact">
        <Detail label="Email">
          {contact.email ? (
            <a
              href={`mailto:${contact.email}`}
              className="break-all underline underline-offset-4"
            >
              {contact.email}
            </a>
          ) : (
            <NotSet />
          )}
        </Detail>
        <Detail label="Phone">
          {contact.phone ? (
            <a
              href={`tel:${contact.phone}`}
              dir="ltr"
              className="tabular-nums underline underline-offset-4"
            >
              {contact.phone}
            </a>
          ) : (
            <NotSet />
          )}
        </Detail>
        <Detail label="Job title">{contact.jobTitle ?? <NotSet />}</Detail>
      </DetailList>
    </div>
  );
}

function Summary({ contact }: { contact: ContactDetail }) {
  return (
    <ContentSurface aria-label="Summary">
      <dl className="grid gap-4 sm:grid-cols-2">
        <Detail label="Company">
          {contact.account ? (
            <span className="flex flex-wrap items-center gap-1.5">
              <Link
                href={`/companies/${contact.account.id}`}
                className="underline underline-offset-4"
              >
                {contact.account.name}
              </Link>
              {contact.account.archived ? (
                <Badge variant="outline">Archived</Badge>
              ) : null}
            </span>
          ) : contact.accountHidden ? (
            <span className="text-muted-foreground">
              Company outside your scope
            </span>
          ) : (
            <NotSet />
          )}
        </Detail>
        <Detail label="Assigned to">
          {contact.owner.name}
          {contact.owner.isActive ? null : (
            <span className="text-muted-foreground"> (inactive)</span>
          )}
        </Detail>
        <Detail label="Created by">
          {contact.createdBy.name}
          <span className="block text-xs text-muted-foreground">
            {format(new Date(contact.createdAt), "d MMM yyyy")}
          </span>
        </Detail>
        <Detail label="Tags">
          {contact.tags.length > 0 ? (
            <span className="flex flex-wrap gap-1">
              {contact.tags.map((t) => (
                <TagBadge key={t.id} tag={t} />
              ))}
            </span>
          ) : (
            <NotSet />
          )}
        </Detail>
      </dl>
    </ContentSurface>
  );
}

export function ContactDetailView({ id }: { id: string }) {
  const canReadNotes = usePermission("ACTIVITIES", "view");
  const canAddNotes = usePermission("ACTIVITIES", "create");
  const canViewFollowUps = usePermission("TASKS", "view");
  const [tab, setTab] = useState("overview");
  const canViewLeads = usePermission("LEADS", "view");
  const { currentData: conversions } = useListLeadConversionsQuery(
    { entity: "CONTACTS", id, page: 1 },
    { skip: !canViewLeads },
  );
  const hasLeadRecords = canViewLeads && Boolean(conversions?.total);
  const {
    data: contact,
    error,
    isLoading,
    isFetching,
    refetch,
  } = useGetContactQuery(id);
  // Owned here, not in the hidden Overview, so queued uploads survive a tab switch.
  const files = useRecordFiles({
    entity: "CONTACTS",
    id,
    canUpload: contact?.actions.edit ?? false,
  });
  const missing =
    isApiError(error) && (error.status === 404 || error.status === 400);
  const { unarchive, isLoading: unarchiving } = useUnarchiveContact();
  const backHref = useListReturnUrl("/contacts");
  const editDialog = useExitableDialog<true>();
  const archiveDialog = useExitableDialog<true>();
  const reassignDialog = useExitableDialog<ReassignSnapshot>();
  const { hide: hideReassign } = reassignDialog;
  const { hide: hideEdit } = editDialog;
  const { hide: hideArchive } = archiveDialog;

  // Close dialogs when this page is hidden (kept mounted) or unmounted.
  useEffect(
    () => () => {
      hideEdit();
      hideArchive();
      hideReassign();
    },
    [hideEdit, hideArchive, hideReassign],
  );

  if (isLoading) {
    return (
      <div className="flex flex-col gap-3">
        <BackButton href={backHref} label="Contacts" />
        <div
          aria-busy="true"
          aria-label="Loading contact"
          className="flex flex-col gap-6"
        >
          <Skeleton className="h-28 w-full rounded-2xl" />
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <Skeleton className="h-72 w-full rounded-2xl" />
            <Skeleton className="h-72 w-full rounded-2xl" />
          </div>
        </div>
      </div>
    );
  }

  // Keep showing cached data through a failed refetch (an open edit sheet stays mounted).
  if (!contact || missing) {
    return (
      <div className="flex flex-col gap-3">
        <BackButton href={backHref} label="Contacts" />
        <ContentSurface className="flex flex-col items-start gap-4">
          {missing ? (
            <Alert variant="destructive">
              <AlertTitle>Contact not found</AlertTitle>
              <AlertDescription>
                It may have been removed, or you may not have access to it.
              </AlertDescription>
            </Alert>
          ) : (
            <>
              <Alert variant="destructive">
                <AlertTitle>Contact could not be loaded</AlertTitle>
                <AlertDescription>
                  Something went wrong. Try again.
                </AlertDescription>
              </Alert>
              <Button
                variant="secondary"
                onClick={() => void refetch()}
                disabled={isFetching}
              >
                Retry
              </Button>
            </>
          )}
        </ContentSurface>
      </div>
    );
  }

  const { actions } = contact;
  // A tab can vanish (access changed); never stay on an empty one.
  const shownTab = tab === "lead-records" && !hasLeadRecords ? "overview" : tab;

  return (
    <Tabs
      value={shownTab}
      onValueChange={(next) => setTab(String(next))}
      className="min-w-0 gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BackButton href={backHref} label="Contacts" />
        {/* Many tabs scroll sideways here on phones, never the page. */}
        <div className="-m-1 max-w-[calc(100%+0.5rem)] overflow-x-auto overflow-y-hidden p-1 [scrollbar-width:none]">
          <TabsList className="max-md:group-data-horizontal/tabs:h-11" aria-label="Contact details">
            <TabsTrigger value="overview" className="px-3">
              Overview
            </TabsTrigger>
            <TabsTrigger value="activity" className="px-3">
              Activity
            </TabsTrigger>
            {hasLeadRecords ? (
              <TabsTrigger value="lead-records" className="px-3">
                Lead records
              </TabsTrigger>
            ) : null}
          </TabsList>
        </div>
      </div>
      <div className="flex flex-col gap-6">
        <ContentSurface className="flex flex-col gap-4">
          {contact.archivedAt ? (
            <Alert>
              <HugeiconsIcon icon={Archive02Icon} strokeWidth={2} />
              <AlertTitle>This contact is archived</AlertTitle>
              <AlertDescription>
                {actions.reassign
                  ? "It is hidden from lists. You can still reassign it. Unarchive it to edit other details."
                  : "It is read-only and hidden from lists. Unarchive it to edit."}
              </AlertDescription>
            </Alert>
          ) : null}
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 flex-col gap-2">
              <h2 className="text-2xl font-semibold tracking-tight break-words">
                {contact.name}
              </h2>
              {contact.jobTitle ? (
                <p className="text-sm text-muted-foreground">
                  {contact.jobTitle}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <ContactRoleBadges
                  isPrimary={contact.isPrimary}
                  isBillingContact={contact.isBillingContact}
                  isDocumentsContact={contact.isDocumentsContact}
                />
                {contact.archivedAt ? (
                  <Badge variant="outline">Archived</Badge>
                ) : null}
                <span>
                  Assigned to: {contact.owner.name}
                  {contact.owner.isActive ? null : " (inactive)"}
                </span>
              </div>
            </div>
            <ButtonGroup>
              {actions.edit ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => editDialog.show(true)}
                >
                  <HugeiconsIcon
                    icon={Edit02Icon}
                    strokeWidth={2}
                    data-icon="inline-start"
                  />
                  Edit
                </Button>
              ) : null}
              {actions.reassign ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    reassignDialog.show(ownerSnapshot("CONTACTS", [contact]))
                  }
                >
                  <HugeiconsIcon
                    icon={UserSwitchIcon}
                    strokeWidth={2}
                    data-icon="inline-start"
                  />
                  Reassign
                </Button>
              ) : null}
              {actions.archive ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => archiveDialog.show(true)}
                >
                  <HugeiconsIcon
                    icon={Archive02Icon}
                    strokeWidth={2}
                    data-icon="inline-start"
                  />
                  Archive
                </Button>
              ) : null}
              {actions.unarchive ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={unarchiving}
                  onClick={() => void unarchive(contact)}
                >
                  {unarchiving ? "Unarchiving…" : "Unarchive"}
                </Button>
              ) : null}
            </ButtonGroup>
          </div>
        </ContentSurface>

        <TabsContent value="overview" keepMounted>
          {/* Kept mounted but asleep, so a half-written note survives a look at another tab. */}
          <Activity mode={shownTab === "overview" ? "visible" : "hidden"}>
            <RecordFileDrop
              files={files}
              className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]"
            >
              <div className="grid min-w-0 gap-4">
                <ContentSurface>
                  <Overview contact={contact} />
                </ContentSurface>
                <Summary contact={contact} />
              </div>
              <div className="grid min-w-0 gap-4">
                {canViewFollowUps ? (
                  <RecordFollowUps
                    key={`follow-ups-${contact.id}`}
                    entity="CONTACTS"
                    recordId={contact.id}
                    recordName={contact.name}
                    ownerId={contact.owner.id}
                    canEdit={actions.edit}
                  />
                ) : null}
                {canReadNotes ? (
                  <RecordNotes
                    key={`notes-${contact.id}`}
                    entity="CONTACTS"
                    recordId={contact.id}
                    recordName={contact.name}
                    canAdd={canAddNotes && actions.edit}
                  />
                ) : null}
                <RecordFiles />
              </div>
            </RecordFileDrop>
          </Activity>
        </TabsContent>
        <TabsContent value="activity" className="min-w-0">
          <ContentSurface>
            <RecordActivity
              key={contact.id}
              entity="CONTACTS"
              id={contact.id}
              recordName={contact.name}
            />
          </ContentSurface>
        </TabsContent>
        {hasLeadRecords ? (
          <TabsContent value="lead-records" className="min-w-0">
            <ContentSurface>
              <ConvertedLeadRecords id={id} entity="CONTACTS" />
            </ContentSurface>
          </TabsContent>
        ) : null}

        <ContactFormSheet
          open={editDialog.open}
          session={editDialog.session}
          openedAt={editDialog.openedAt}
          contactId={editDialog.value ? contact.id : undefined}
          onClose={editDialog.hide}
          onExited={editDialog.clear}
        />
        <ReassignDialog dialog={reassignDialog} />
        <ArchiveContactDialog
          open={archiveDialog.open}
          contact={archiveDialog.value ? contact : null}
          onClose={archiveDialog.hide}
          onExited={archiveDialog.clear}
        />
      </div>
    </Tabs>
  );
}
