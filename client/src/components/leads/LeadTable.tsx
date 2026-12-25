"use client";

import Link from "next/link";
import { formatDistanceToNowStrict } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { NotSet } from "@/components/common/DetailFields";
import {
  SortHead,
  TABLE_EDGE_END as EDGE_END,
  TABLE_EDGE_START as EDGE_START,
  TABLE_HEAD as HEAD,
} from "@/components/common/SortHead";
import { TagBadge } from "@/components/common/TagBadge";
import { FollowUpDateBadge } from "@/components/follow-ups/FollowUpDateBadge";
import { LeadStatusBadge } from "@/components/leads/LeadStatusBadge";
import { NeedsAssigningBadge } from "@/components/leads/NeedsAssigningBadge";
import {
  LeadActionsMenu,
  hasLeadAction,
  type LeadRowHandlers,
} from "@/components/leads/LeadActionsMenu";
import type { useRowSelection } from "@/hooks/useRowSelection";
import { cn } from "@/lib/utils";
import type { LeadListItem, LeadSort } from "@/types";

export const LEAD_COLUMNS = [
  { key: "company", label: "Company" },
  { key: "phone", label: "Phone" },
  { key: "email", label: "Email" },
  { key: "status", label: "Status" },
  { key: "nextFollowUp", label: "Next follow-up" },
  { key: "source", label: "Source" },
  { key: "owner", label: "Assigned to" },
  { key: "tags", label: "Tags" },
  { key: "added", label: "Added" },
] as const;

export type LeadColumnKey = (typeof LEAD_COLUMNS)[number]["key"];
export const LEAD_COLUMN_KEYS = LEAD_COLUMNS.map((c) => c.key);
/** Email is off until someone turns it on; phone is what staff reach for first. */
export const LEAD_DEFAULT_HIDDEN: readonly LeadColumnKey[] = ["email"];

export function LeadTable({
  leads,
  sort,
  onSort,
  selectableIds,
  selection,
  isVisible,
  ...handlers
}: {
  leads: LeadListItem[];
  sort: LeadSort;
  onSort: (next: LeadSort) => void;
  selectableIds: string[];
  selection: ReturnType<typeof useRowSelection<LeadListItem>>;
  isVisible: (key: LeadColumnKey) => boolean;
} & LeadRowHandlers) {
  const showSelection = selectableIds.length > 0;
  const allSelected = showSelection && selection.count === selectableIds.length;
  const eligible = new Set(selectableIds);
  return (
    <div
      role="region"
      tabIndex={0}
      aria-label="Leads table"
      className="min-h-0 overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:flex-1 [&_[data-slot=table-container]]:overflow-visible! max-md:[&_td]:py-3"
    >
      <Table>
        <TableHeader>
          <TableRow className="border-border/60 hover:bg-transparent">
            {showSelection ? (
              <TableHead className={cn(HEAD, "w-10", EDGE_START)}>
                <Checkbox
                  aria-label="Select all leads on this page"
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
            {isVisible("phone") ? (
              <TableHead className={HEAD}>Phone</TableHead>
            ) : null}
            {isVisible("email") ? (
              <TableHead className={HEAD}>Email</TableHead>
            ) : null}
            {isVisible("status") ? (
              <TableHead className={HEAD}>Status</TableHead>
            ) : null}
            {isVisible("nextFollowUp") ? (
              <SortHead
                label="Next follow-up"
                sortKey="nextFollowUpAt"
                sort={sort}
                onSort={onSort}
              />
            ) : null}
            {isVisible("source") ? (
              <TableHead className={HEAD}>Source</TableHead>
            ) : null}
            {isVisible("owner") ? (
              <TableHead className={HEAD}>Assigned to</TableHead>
            ) : null}
            {isVisible("tags") ? (
              <TableHead className={HEAD}>Tags</TableHead>
            ) : null}
            {isVisible("added") ? (
              <SortHead
                label="Added"
                sortKey="createdAt"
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
          {leads.map((lead) => {
            const extraTags = lead.tags.length - 2;
            return (
              <TableRow
                key={lead.id}
                aria-selected={
                  showSelection ? selection.isSelected(lead.id) : undefined
                }
                className={cn(
                  "h-12 border-border/60 hover:bg-muted/40",
                  selection.isSelected(lead.id) && "bg-muted/60",
                )}
              >
                {showSelection ? (
                  <TableCell className={cn("w-10 py-0", EDGE_START)}>
                    {eligible.has(lead.id) ? (
                      <Checkbox
                        aria-label={`Select ${lead.name}`}
                        checked={selection.isSelected(lead.id)}
                        onCheckedChange={(checked) =>
                          selection.toggle(lead.id, checked)
                        }
                      />
                    ) : null}
                  </TableCell>
                ) : null}
                <TableCell className={cn("py-1", !showSelection && EDGE_START)}>
                  <div className="flex items-center gap-1.5">
                    <Link
                      href={`/leads/${lead.id}`}
                      title={lead.name}
                      className="block max-w-64 truncate font-medium underline-offset-4 hover:underline"
                    >
                      {lead.name}
                    </Link>
                    {lead.archivedAt ? (
                      <Badge variant="outline">Archived</Badge>
                    ) : null}
                    {lead.needsAssigning ? <NeedsAssigningBadge /> : null}
                  </div>
                  {lead.jobTitle ? (
                    <div
                      title={lead.jobTitle}
                      className="max-w-64 truncate text-xs text-muted-foreground"
                    >
                      {lead.jobTitle}
                    </div>
                  ) : null}
                </TableCell>
                {isVisible("company") ? (
                  <TableCell className="py-0">
                    {lead.companyName ? (
                      <span
                        title={lead.companyName}
                        className="block max-w-48 truncate"
                      >
                        {lead.companyName}
                      </span>
                    ) : (
                      <NotSet />
                    )}
                  </TableCell>
                ) : null}
                {isVisible("phone") ? (
                  <TableCell className="py-0 whitespace-nowrap">
                    {lead.phone ? (
                      <span dir="ltr" className="tabular-nums">
                        {lead.phone}
                      </span>
                    ) : (
                      <NotSet />
                    )}
                  </TableCell>
                ) : null}
                {isVisible("email") ? (
                  <TableCell className="py-0">
                    {lead.email ? (
                      <span
                        title={lead.email}
                        className="block max-w-56 truncate"
                      >
                        {lead.email}
                      </span>
                    ) : (
                      <NotSet />
                    )}
                  </TableCell>
                ) : null}
                {isVisible("status") ? (
                  <TableCell className="py-0">
                    <LeadStatusBadge status={lead.status} className="flex" />
                  </TableCell>
                ) : null}
                {isVisible("nextFollowUp") ? (
                  <TableCell className="py-0 whitespace-nowrap">
                    {lead.nextFollowUpAt ? (
                      <FollowUpDateBadge dueAt={lead.nextFollowUpAt} />
                    ) : (
                      <NotSet />
                    )}
                  </TableCell>
                ) : null}
                {isVisible("source") ? (
                  <TableCell className="py-0">
                    {lead.source ? (
                      <span
                        title={lead.source.name}
                        className="block max-w-40 truncate"
                      >
                        {lead.source.name}
                        {lead.source.isActive ? null : (
                          <span className="text-muted-foreground">
                            {" "}
                            (inactive)
                          </span>
                        )}
                      </span>
                    ) : (
                      <NotSet />
                    )}
                  </TableCell>
                ) : null}
                {isVisible("owner") ? (
                  <TableCell className="py-0">
                    <span
                      className="block max-w-40 truncate"
                      title={lead.owner.name}
                    >
                      {lead.owner.name}
                      {lead.owner.isActive ? null : (
                        <span className="text-muted-foreground">
                          {" "}
                          (inactive)
                        </span>
                      )}
                    </span>
                  </TableCell>
                ) : null}
                {isVisible("tags") ? (
                  <TableCell className="py-0">
                    <div className="flex items-center gap-1">
                      {lead.tags.slice(0, 2).map((tag) => (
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
                {isVisible("added") ? (
                  <TableCell className="py-0 whitespace-nowrap">
                    <time
                      dateTime={lead.createdAt}
                      title={new Date(lead.createdAt).toLocaleString()}
                    >
                      {formatDistanceToNowStrict(new Date(lead.createdAt), {
                        addSuffix: true,
                      })}
                    </time>
                  </TableCell>
                ) : null}
                <TableCell className={cn("py-0", EDGE_END)}>
                  {hasLeadAction(lead) ? (
                    <LeadActionsMenu lead={lead} {...handlers} />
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
