"use client";

import { Activity, useEffect, useState } from "react";
import Link from "next/link";
import { countryName } from "@/lib/countries";
import { format } from "date-fns";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Archive02Icon,
  Edit02Icon,
  UserAccountIcon,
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
import { isApiError } from "@/lib/api-error";
import { useListReturnUrl } from "@/lib/list-return";
import { AccountContactsTab } from "@/components/contacts/AccountContactsTab";
import { AccountDealsTab } from "@/components/deals/AccountDealsTab";
import { usePermission } from "@/hooks/usePermission";
import { ReassignDialog } from "@/components/ownership/ReassignDialog";
import { ownerSnapshot, type ReassignSnapshot } from "@/lib/ownership";
import { ConvertedLeadRecords } from "@/components/leads/ConvertedLeadRecords";
import { useListLeadConversionsQuery } from "@/store/api/leadConversionApi";
import { RecordActivity } from "@/components/activities/RecordActivity";
import { RecordNotes } from "@/components/activities/RecordNotes";
import { RecordFollowUps } from "@/components/follow-ups/RecordFollowUps";
import { RecordFileDrop } from "@/components/files/RecordFileDrop";
import { RecordFiles } from "@/components/files/RecordFiles";
import { useRecordFiles } from "@/hooks/useRecordFiles";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { AccountFormSheet } from "@/components/accounts/AccountFormSheet";
import { AccountStatusBadge } from "@/components/accounts/AccountStatusBadge";
import { ArchiveAccountDialog } from "@/components/accounts/ArchiveAccountDialog";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { useUnarchiveAccount } from "@/hooks/useUnarchiveAccount";
import { useGetAccountQuery } from "@/store/api/accountsApi";
import { useGetClientQuery } from "@/store/api/clientsApi";
import { ACCOUNT_SIZES, industryLabel } from "@/lib/constants";
import type { AccountDetail } from "@/types";

function formatAddress(a: AccountDetail): string | null {
  const parts = [
    a.addressLine1,
    a.addressLine2,
    a.city,
    a.region,
    a.postalCode,
    countryName(a.country),
  ]
    .map((p) => p?.trim())
    .filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

function Overview({ account }: { account: AccountDetail }) {
  const address = formatAddress(account);
  return (
    <div className="flex flex-col gap-8">
      <DetailList title="Company">
        <Detail label="Website">{account.website ?? <NotSet />}</Detail>
        <Detail label="Industry">
          {industryLabel(account.industry) ?? <NotSet />}
        </Detail>
        <Detail label="Size">
          {account.size &&
          (ACCOUNT_SIZES as readonly string[]).includes(account.size)
            ? `${account.size} employees`
            : (account.size ?? <NotSet />)}
        </Detail>
        <Detail label="Phone">
          {account.phone ? (
            <span dir="ltr" className="tabular-nums">
              {account.phone}
            </span>
          ) : (
            <NotSet />
          )}
        </Detail>
      </DetailList>
      <DetailList title="Registration">
        <Detail label="TRN">
          {account.trn ? (
            <span className="tabular-nums">{account.trn}</span>
          ) : (
            <NotSet />
          )}
        </Detail>
        <Detail label="Trade licence number">
          {account.tradeLicenseNumber ?? <NotSet />}
        </Detail>
      </DetailList>
      <DetailList title="Address">
        <div className="sm:col-span-2">
          <Detail label="Address">{address ?? <NotSet />}</Detail>
        </div>
      </DetailList>
    </div>
  );
}

function Summary({ account }: { account: AccountDetail }) {
  return (
    <ContentSurface aria-label="Summary">
      <dl className="grid gap-4 sm:grid-cols-2">
        <Detail label="Assigned to">
          {account.owner.name}
          {account.owner.isActive ? null : (
            <span className="text-muted-foreground"> (inactive)</span>
          )}
        </Detail>
        <Detail label="Created by">
          {account.createdBy.name}
          <span className="block text-xs text-muted-foreground">
            {format(new Date(account.createdAt), "d MMM yyyy")}
          </span>
        </Detail>
        <Detail label="Tags">
          {account.tags.length > 0 ? (
            <span className="flex flex-wrap gap-1">
              {account.tags.map((t) => (
                <TagBadge key={t.id} tag={t} />
              ))}
            </span>
          ) : (
            <NotSet />
          )}
        </Detail>
        <Detail label="Parent company">
          {account.parent ? (
            <Link
              href={`/companies/${account.parent.id}`}
              className="underline underline-offset-4"
            >
              {account.parent.name}
            </Link>
          ) : account.parentHidden ? (
            <span className="text-muted-foreground">
              Parent company outside your scope
            </span>
          ) : (
            <NotSet />
          )}
        </Detail>
        <Detail label="Child companies">
          {account.children.length > 0 ? (
            <ul className="flex flex-col gap-1">
              {account.children.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/companies/${c.id}`}
                    className="underline underline-offset-4"
                  >
                    {c.name}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <span className="text-muted-foreground">None</span>
          )}
        </Detail>
      </dl>
    </ContentSurface>
  );
}

export function AccountDetailView({ id }: { id: string }) {
  const canReadNotes = usePermission("ACTIVITIES", "view");
  const canAddNotes = usePermission("ACTIVITIES", "create");
  const canViewFollowUps = usePermission("TASKS", "view");
  const [tab, setTab] = useState("overview");
  const canViewLeads = usePermission("LEADS", "view");
  const { currentData: conversions } = useListLeadConversionsQuery(
    { entity: "ACCOUNTS", id, page: 1 },
    { skip: !canViewLeads },
  );
  const hasLeadRecords = canViewLeads && Boolean(conversions?.total);
  const {
    data: account,
    error,
    isLoading,
    isFetching,
    refetch,
  } = useGetAccountQuery(id);
  // Owned here, not in the hidden Overview, so queued uploads survive a tab switch.
  const files = useRecordFiles({
    entity: "ACCOUNTS",
    id,
    canUpload: account?.actions.edit ?? false,
  });
  const missing =
    isApiError(error) && (error.status === 404 || error.status === 400);
  const { unarchive, isLoading: unarchiving } = useUnarchiveAccount();
  const backHref = useListReturnUrl("/companies");
  const canViewContacts = usePermission("CONTACTS", "view");
  const canViewDeals = usePermission("DEALS", "view");
  // A company that is a client links to its client page; a 404 (not a client) shows nothing.
  const { data: clientPage } = useGetClientQuery(id);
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
        <BackButton href={backHref} label="Companies" />
        <div
          aria-busy="true"
          aria-label="Loading company"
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
  if (!account || missing) {
    return (
      <div className="flex flex-col gap-3">
        <BackButton href={backHref} label="Companies" />
        <ContentSurface className="flex flex-col items-start gap-4">
          {missing ? (
            <Alert variant="destructive">
              <AlertTitle>Company not found</AlertTitle>
              <AlertDescription>
                It may have been removed, or you may not have access to it.
              </AlertDescription>
            </Alert>
          ) : (
            <>
              <Alert variant="destructive">
                <AlertTitle>Company could not be loaded</AlertTitle>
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

  const { actions } = account;
  // A tab can vanish (access changed); never stay on an empty one.
  const shownTab =
    (tab === "contacts" && !canViewContacts) ||
    (tab === "deals" && !canViewDeals) ||
    (tab === "lead-records" && !hasLeadRecords)
      ? "overview"
      : tab;

  return (
    <Tabs
      value={shownTab}
      onValueChange={(next) => setTab(String(next))}
      className="min-w-0 gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BackButton href={backHref} label="Companies" />
        {/* Many tabs scroll sideways here on phones, never the page. */}
        <div className="-m-1 max-w-[calc(100%+0.5rem)] overflow-x-auto overflow-y-hidden p-1 [scrollbar-width:none]">
          <TabsList className="max-md:group-data-horizontal/tabs:h-11" aria-label="Company details">
            <TabsTrigger value="overview" className="px-3">
              Overview
            </TabsTrigger>
            <TabsTrigger value="activity" className="px-3">
              Activity
            </TabsTrigger>
            {canViewContacts ? (
              <TabsTrigger value="contacts" className="px-3">
                Contacts
              </TabsTrigger>
            ) : null}
            {canViewDeals ? (
              <TabsTrigger value="deals" className="px-3">
                Deals
              </TabsTrigger>
            ) : null}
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
          {account.archivedAt ? (
            <Alert>
              <HugeiconsIcon icon={Archive02Icon} strokeWidth={2} />
              <AlertTitle>This company is archived</AlertTitle>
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
                {account.name}
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <AccountStatusBadge status={account.status} />
                {account.archivedAt ? (
                  <Badge variant="outline">Archived</Badge>
                ) : null}
                <span>
                  Assigned to: {account.owner.name}
                  {account.owner.isActive ? null : " (inactive)"}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {clientPage ? (
                <Button
                  variant="outline"
                  nativeButton={false}
                  render={<Link href={`/clients/${clientPage.id}`} />}
                >
                  <HugeiconsIcon
                    icon={UserAccountIcon}
                    strokeWidth={2}
                    data-icon="inline-start"
                  />
                  Open client page
                </Button>
              ) : null}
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
                    reassignDialog.show(ownerSnapshot("ACCOUNTS", [account]))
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
                  onClick={() => void unarchive(account)}
                >
                  {unarchiving ? "Unarchiving…" : "Unarchive"}
                </Button>
              ) : null}
              </ButtonGroup>
            </div>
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
                  <Overview account={account} />
                </ContentSurface>
                <Summary account={account} />
              </div>
              <div className="grid min-w-0 gap-4">
                {canViewFollowUps ? (
                  <RecordFollowUps
                    key={`follow-ups-${account.id}`}
                    entity="ACCOUNTS"
                    recordId={account.id}
                    recordName={account.name}
                    ownerId={account.owner.id}
                    canEdit={actions.edit}
                  />
                ) : null}
                {canReadNotes ? (
                  <RecordNotes
                    key={`notes-${account.id}`}
                    entity="ACCOUNTS"
                    recordId={account.id}
                    recordName={account.name}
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
              key={account.id}
              entity="ACCOUNTS"
              id={account.id}
              recordName={account.name}
            />
          </ContentSurface>
        </TabsContent>
        {canViewContacts ? (
          <TabsContent value="contacts" className="min-w-0">
            <ContentSurface>
              <AccountContactsTab key={account.id} account={account} />
            </ContentSurface>
          </TabsContent>
        ) : null}
        {canViewDeals ? (
          <TabsContent value="deals" className="min-w-0">
            <ContentSurface>
              <AccountDealsTab key={account.id} account={account} />
            </ContentSurface>
          </TabsContent>
        ) : null}
        {hasLeadRecords ? (
          <TabsContent value="lead-records" className="min-w-0">
            <ContentSurface>
              <ConvertedLeadRecords id={id} entity="ACCOUNTS" />
            </ContentSurface>
          </TabsContent>
        ) : null}

        <AccountFormSheet
          open={editDialog.open}
          session={editDialog.session}
          openedAt={editDialog.openedAt}
          accountId={editDialog.value ? account.id : undefined}
          onClose={editDialog.hide}
          onExited={editDialog.clear}
        />
        <ReassignDialog dialog={reassignDialog} />
        <ArchiveAccountDialog
          open={archiveDialog.open}
          account={archiveDialog.value ? account : null}
          onClose={archiveDialog.hide}
          onExited={archiveDialog.clear}
        />
      </div>
    </Tabs>
  );
}
