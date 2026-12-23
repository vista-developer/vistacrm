"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon } from "@hugeicons/core-free-icons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { NotSet } from "@/components/common/DetailFields";
import { ListPagination } from "@/components/common/ListPagination";
import { ArchiveContactDialog } from "@/components/contacts/ArchiveContactDialog";
import { ContactFormSheet } from "@/components/contacts/ContactFormSheet";
import { ContactRoleBadges } from "@/components/contacts/ContactRoleBadges";
import { ContactActionsMenu } from "@/components/contacts/ContactTable";
import { ReassignDialog } from "@/components/ownership/ReassignDialog";
import { ownerSnapshot, type ReassignSnapshot } from "@/lib/ownership";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { useUnarchiveContact } from "@/hooks/useUnarchiveContact";
import { useListContactsQuery } from "@/store/api/contactsApi";
import type { ContactSummary } from "@/types";

const PAGE_SIZE = 25;

/**
 * "Contacts" tab of the company page. Mount it only while the tab is open (the tab panel does),
 * so the query runs once the tab is opened. Page state is local.
 */
export function AccountContactsTab({
  account,
}: {
  account: { id: string; name: string; archivedAt: string | null };
}) {
  const [page, setPage] = useState(1);
  const { unarchive } = useUnarchiveContact();
  const formDialog = useExitableDialog<{ contactId?: string }>();
  const archiveDialog = useExitableDialog<ContactSummary>();
  const reassignDialog = useExitableDialog<ReassignSnapshot>();
  const { hide: hideReassign } = reassignDialog;
  const { hide: hideForm } = formDialog;
  const { hide: hideArchive } = archiveDialog;

  // Close dialogs when the page is hidden (kept mounted) or the tab closes.
  useEffect(
    () => () => {
      hideForm();
      hideArchive();
      hideReassign();
    },
    [hideForm, hideArchive, hideReassign],
  );

  const { data, currentData, isLoading, isFetching, isError, refetch } =
    useListContactsQuery({
      accountIds: account.id,
      sort: "role",
      page,
      limit: PAGE_SIZE,
    });

  // Archived the last row of a later page: go back to the last valid page.
  if (
    currentData &&
    currentData.items.length === 0 &&
    currentData.total > 0 &&
    !isFetching
  ) {
    const lastPage = Math.max(1, Math.ceil(currentData.total / PAGE_SIZE));
    if (lastPage !== page) setPage(lastPage);
  }

  // A failed page keeps the previous page in `data`; show the error unless this page has rows.
  const view = isError && !currentData ? undefined : data;
  const canAdd = account.archivedAt === null;
  const addButton = canAdd ? (
    <PermissionGate module="CONTACTS" action="create">
      <Button type="button" size="sm" onClick={() => formDialog.show({})}>
        <HugeiconsIcon
          icon={Add01Icon}
          strokeWidth={2}
          data-icon="inline-start"
        />
        Add contact
      </Button>
    </PermissionGate>
  ) : null;

  let body;
  if (isLoading) {
    body = (
      <div
        aria-busy="true"
        aria-label="Loading contacts"
        className="flex flex-col gap-2"
      >
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-11 w-full" />
        ))}
      </div>
    );
  } else if (!view) {
    body = isError ? (
      <div className="flex flex-col items-start gap-3">
        <Alert variant="destructive">
          <AlertTitle>Contacts could not be loaded</AlertTitle>
          <AlertDescription>Something went wrong. Try again.</AlertDescription>
        </Alert>
        <Button
          variant="secondary"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          Retry
        </Button>
      </div>
    ) : null;
  } else if (view.items.length === 0 && view.total === 0) {
    body = (
      <div className="flex flex-col items-start gap-3 rounded-xl bg-muted/40 p-6">
        <p className="text-sm text-muted-foreground">
          No contacts for this company yet.
        </p>
        {addButton}
      </div>
    );
  } else {
    body = (
      <div className="flex flex-col gap-3">
        <Table aria-label={`Contacts of ${account.name}`}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Name</TableHead>
              <TableHead>Job title</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead>Roles</TableHead>
              <TableHead className="w-12">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {view.items.map((contact) => (
              <TableRow key={contact.id} className="h-11">
                <TableCell className="py-0">
                  <span className="flex items-center gap-1.5">
                    <Link
                      href={`/contacts/${contact.id}`}
                      title={contact.name}
                      className="block max-w-48 truncate font-medium underline-offset-4 hover:underline"
                    >
                      {contact.name}
                    </Link>
                    {contact.archivedAt ? (
                      <Badge variant="outline">Archived</Badge>
                    ) : null}
                  </span>
                </TableCell>
                <TableCell className="py-0">
                  {contact.jobTitle ? (
                    <span
                      title={contact.jobTitle}
                      className="block max-w-40 truncate"
                    >
                      {contact.jobTitle}
                    </span>
                  ) : (
                    <NotSet />
                  )}
                </TableCell>
                <TableCell className="py-0">
                  {contact.email ? (
                    <span
                      title={contact.email}
                      className="block max-w-48 truncate"
                    >
                      {contact.email}
                    </span>
                  ) : (
                    <NotSet />
                  )}
                </TableCell>
                <TableCell className="py-0 whitespace-nowrap">
                  {contact.phone ? (
                    <span dir="ltr" className="tabular-nums">
                      {contact.phone}
                    </span>
                  ) : (
                    <NotSet />
                  )}
                </TableCell>
                <TableCell className="py-0">
                  {contact.isPrimary ||
                  contact.isBillingContact ||
                  contact.isDocumentsContact ? (
                    <ContactRoleBadges
                      isPrimary={contact.isPrimary}
                      isBillingContact={contact.isBillingContact}
                      isDocumentsContact={contact.isDocumentsContact}
                    />
                  ) : (
                    <span className="text-muted-foreground">None</span>
                  )}
                </TableCell>
                <TableCell className="py-0">
                  {contact.actions.edit ||
                  contact.actions.reassign ||
                  contact.actions.archive ||
                  contact.actions.unarchive ? (
                    <ContactActionsMenu
                      contact={contact}
                      onEdit={(c) => formDialog.show({ contactId: c.id })}
                      onReassign={(row) =>
                        reassignDialog.show(ownerSnapshot("CONTACTS", [row]))
                      }
                      onArchive={(c) => archiveDialog.show(c)}
                      onUnarchive={(c) => void unarchive(c)}
                    />
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <ListPagination
          page={view.page}
          limit={view.limit}
          total={view.total}
          isFetching={isFetching}
          onPageChange={setPage}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {view && view.total > 0 ? (
        <div className="flex justify-end">{addButton}</div>
      ) : null}
      {body}
      <ContactFormSheet
        open={formDialog.open}
        session={formDialog.session}
        openedAt={formDialog.openedAt}
        contactId={formDialog.value?.contactId}
        defaultAccount={{ id: account.id, name: account.name, domain: null }}
        onClose={formDialog.hide}
        onExited={formDialog.clear}
      />
      <ReassignDialog dialog={reassignDialog} />
      <ArchiveContactDialog
        open={archiveDialog.open}
        contact={archiveDialog.value}
        onClose={archiveDialog.hide}
        onExited={archiveDialog.clear}
      />
    </div>
  );
}
