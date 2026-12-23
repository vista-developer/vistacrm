"use client";

import Link from "next/link";
import { Checkbox } from "@/components/ui/checkbox";
import type { useRowSelection } from "@/hooks/useRowSelection";
import { formatDistanceToNowStrict } from "date-fns";
import { HugeiconsIcon } from "@hugeicons/react";
import { MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import { TagBadge } from "@/components/common/TagBadge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  SortHead,
  TABLE_EDGE_END as EDGE_END,
  TABLE_EDGE_START as EDGE_START,
  TABLE_HEAD as HEAD,
} from "@/components/common/SortHead";
import { NotSet } from "@/components/common/DetailFields";
import { ContactRoleBadges } from "@/components/contacts/ContactRoleBadges";
import { cn } from "@/lib/utils";
import type { ContactSort, ContactSummary } from "@/types";

export const CONTACT_COLUMNS = [
  { key: "company", label: "Company" },
  { key: "jobTitle", label: "Job title" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "roles", label: "Roles" },
  { key: "owner", label: "Assigned to" },
  { key: "tags", label: "Tags" },
  { key: "updated", label: "Updated" },
] as const;

export type ContactColumnKey = (typeof CONTACT_COLUMNS)[number]["key"];
export const CONTACT_COLUMN_KEYS = CONTACT_COLUMNS.map((c) => c.key);

export function ContactCompanyCell({ contact }: { contact: ContactSummary }) {
  if (contact.account) {
    return (
      <div className="flex items-center gap-1.5">
        <Link
          href={`/companies/${contact.account.id}`}
          title={contact.account.name}
          className="block max-w-48 truncate underline-offset-4 hover:underline"
        >
          {contact.account.name}
        </Link>
        {contact.account.archived ? (
          <Badge variant="outline">Archived</Badge>
        ) : null}
      </div>
    );
  }
  if (contact.accountHidden) {
    return <span className="text-muted-foreground">Outside your scope</span>;
  }
  return <NotSet />;
}

export function ContactTable({
  contacts,
  sort,
  onSort,
  onEdit,
  onReassign,
  selectableIds,
  selection,
  onArchive,
  onUnarchive,
  isVisible,
}: {
  contacts: ContactSummary[];
  sort: ContactSort;
  onSort: (next: ContactSort) => void;
  onEdit: (contact: ContactSummary) => void;
  onReassign: (contact: ContactSummary) => void;
  selectableIds: string[];
  selection: ReturnType<typeof useRowSelection<ContactSummary>>;
  onArchive: (contact: ContactSummary) => void;
  onUnarchive: (contact: ContactSummary) => void;
  isVisible: (key: ContactColumnKey) => boolean;
}) {
  const showSelection = selectableIds.length > 0;
  const allSelected = showSelection && selection.count === selectableIds.length;
  const eligible = new Set(selectableIds);
  return (
    <div
      role="region"
      tabIndex={0}
      aria-label="Contacts table"
      className="min-h-0 overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:flex-1 [&_[data-slot=table-container]]:overflow-visible! max-md:[&_td]:py-3"
    >
      <Table>
        <TableHeader>
          <TableRow className="border-border/60 hover:bg-transparent">
            {showSelection ? (
              <TableHead className={cn(HEAD, "w-10", EDGE_START)}>
                <Checkbox
                  aria-label="Select all contacts on this page"
                  checked={allSelected}
                  indeterminate={selection.count > 0 && !allSelected}
                  onCheckedChange={() =>
                    selection.toggleAll(!allSelected, selectableIds)
                  }
                />
              </TableHead>
            ) : null}
            <SortHead
              label="Name"
              sortKey="name"
              sort={sort}
              onSort={onSort}
              className={showSelection ? undefined : EDGE_START}
            />
            {isVisible("company") ? (
              <TableHead className={HEAD}>Company</TableHead>
            ) : null}
            {isVisible("jobTitle") ? (
              <TableHead className={HEAD}>Job title</TableHead>
            ) : null}
            {isVisible("email") ? (
              <TableHead className={HEAD}>Email</TableHead>
            ) : null}
            {isVisible("phone") ? (
              <TableHead className={HEAD}>Phone</TableHead>
            ) : null}
            {isVisible("roles") ? (
              <TableHead className={HEAD}>Roles</TableHead>
            ) : null}
            {isVisible("owner") ? (
              <TableHead className={HEAD}>Assigned to</TableHead>
            ) : null}
            {isVisible("tags") ? (
              <TableHead className={HEAD}>Tags</TableHead>
            ) : null}
            {isVisible("updated") ? (
              <SortHead
                label="Updated"
                sortKey="updatedAt"
                sort={sort}
                onSort={onSort}
              />
            ) : null}
            <TableHead className={cn(HEAD, "w-12", EDGE_END)}>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {contacts.map((contact) => {
            const { actions } = contact;
            const hasAction =
              actions.edit ||
              actions.reassign ||
              actions.archive ||
              actions.unarchive;
            const extraTags = contact.tags.length - 2;
            return (
              <TableRow
                key={contact.id}
                aria-selected={
                  showSelection ? selection.isSelected(contact.id) : undefined
                }
                className={cn(
                  "h-11 border-border/60 hover:bg-muted/40",
                  selection.isSelected(contact.id) && "bg-muted/60",
                )}
              >
                {showSelection ? (
                  <TableCell className={cn("w-10 py-0", EDGE_START)}>
                    {eligible.has(contact.id) ? (
                      <Checkbox
                        aria-label={`Select ${contact.name}`}
                        checked={selection.isSelected(contact.id)}
                        onCheckedChange={(checked) =>
                          selection.toggle(contact.id, checked)
                        }
                      />
                    ) : null}
                  </TableCell>
                ) : null}
                <TableCell className={cn("py-0", !showSelection && EDGE_START)}>
                  <div className="flex items-center gap-1.5">
                    <Link
                      href={`/contacts/${contact.id}`}
                      title={contact.name}
                      className="block max-w-64 truncate font-medium underline-offset-4 hover:underline"
                    >
                      {contact.name}
                    </Link>
                    {contact.archivedAt ? (
                      <Badge variant="outline">Archived</Badge>
                    ) : null}
                  </div>
                </TableCell>
                {isVisible("company") ? (
                  <TableCell className="py-0">
                    <ContactCompanyCell contact={contact} />
                  </TableCell>
                ) : null}
                {isVisible("jobTitle") ? (
                  <TableCell className="py-0">
                    {contact.jobTitle ? (
                      <span
                        title={contact.jobTitle}
                        className="block max-w-48 truncate"
                      >
                        {contact.jobTitle}
                      </span>
                    ) : (
                      <NotSet />
                    )}
                  </TableCell>
                ) : null}
                {isVisible("email") ? (
                  <TableCell className="py-0">
                    {contact.email ? (
                      <span
                        title={contact.email}
                        className="block max-w-56 truncate"
                      >
                        {contact.email}
                      </span>
                    ) : (
                      <NotSet />
                    )}
                  </TableCell>
                ) : null}
                {isVisible("phone") ? (
                  <TableCell className="py-0 whitespace-nowrap">
                    {contact.phone ? (
                      <span dir="ltr" className="tabular-nums">
                        {contact.phone}
                      </span>
                    ) : (
                      <NotSet />
                    )}
                  </TableCell>
                ) : null}
                {isVisible("roles") ? (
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
                ) : null}
                {isVisible("owner") ? (
                  <TableCell className="py-0">
                    <span
                      className="block max-w-40 truncate"
                      title={contact.owner.name}
                    >
                      {contact.owner.name}
                    </span>
                    {contact.owner.isActive ? null : (
                      <span className="text-muted-foreground"> (inactive)</span>
                    )}
                  </TableCell>
                ) : null}
                {isVisible("tags") ? (
                  <TableCell className="py-0">
                    <div className="flex items-center gap-1">
                      {contact.tags.slice(0, 2).map((tag) => (
                        <TagBadge key={tag.id} tag={tag} className="max-w-28" />
                      ))}
                      {extraTags > 0 ? (
                        <Badge variant="secondary">
                          +{extraTags}
                          <span className="sr-only"> more tags</span>
                        </Badge>
                      ) : null}
                    </div>
                  </TableCell>
                ) : null}
                {isVisible("updated") ? (
                  <TableCell className="py-0 whitespace-nowrap">
                    <time
                      dateTime={contact.updatedAt}
                      title={new Date(contact.updatedAt).toLocaleString()}
                    >
                      {formatDistanceToNowStrict(new Date(contact.updatedAt), {
                        addSuffix: true,
                      })}
                    </time>
                  </TableCell>
                ) : null}
                <TableCell className={cn("py-0", EDGE_END)}>
                  {hasAction ? (
                    <ContactActionsMenu
                      contact={contact}
                      onEdit={onEdit}
                      onReassign={onReassign}
                      onArchive={onArchive}
                      onUnarchive={onUnarchive}
                    />
                  ) : null}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

/** Row actions menu, shared with the company page's Contacts tab. */
export function ContactActionsMenu({
  contact,
  onEdit,
  onReassign,
  onArchive,
  onUnarchive,
}: {
  contact: ContactSummary;
  onEdit: (contact: ContactSummary) => void;
  onReassign: (contact: ContactSummary) => void;
  onArchive: (contact: ContactSummary) => void;
  onUnarchive: (contact: ContactSummary) => void;
}) {
  const { actions } = contact;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${contact.name}`}
          />
        }
      >
        <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuGroup>
          {actions.edit ? (
            <DropdownMenuItem onClick={() => onEdit(contact)}>
              Edit
            </DropdownMenuItem>
          ) : null}
          {actions.reassign ? (
            <DropdownMenuItem onClick={() => onReassign(contact)}>
              Reassign
            </DropdownMenuItem>
          ) : null}
          {actions.archive ? (
            <DropdownMenuItem
              variant="destructive"
              onClick={() => onArchive(contact)}
            >
              Archive
            </DropdownMenuItem>
          ) : null}
          {actions.unarchive ? (
            <DropdownMenuItem onClick={() => onUnarchive(contact)}>
              Unarchive
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
