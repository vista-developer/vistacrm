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
import { AccountStatusBadge } from "@/components/accounts/AccountStatusBadge";
import {
  SortHead,
  TABLE_EDGE_END as EDGE_END,
  TABLE_EDGE_START as EDGE_START,
  TABLE_HEAD as HEAD,
} from "@/components/common/SortHead";
import { cn } from "@/lib/utils";
import { industryLabel } from "@/lib/constants";
import type { AccountSort, AccountSummary } from "@/types";

export const ACCOUNT_COLUMNS = [
  { key: "website", label: "Website" },
  { key: "status", label: "Status" },
  { key: "owner", label: "Assigned to" },
  { key: "industry", label: "Industry" },
  { key: "city", label: "City" },
  { key: "tags", label: "Tags" },
  { key: "updated", label: "Updated" },
] as const;

export type AccountColumnKey = (typeof ACCOUNT_COLUMNS)[number]["key"];
export const ACCOUNT_COLUMN_KEYS = ACCOUNT_COLUMNS.map((c) => c.key);

export function AccountTable({
  accounts,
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
  accounts: AccountSummary[];
  sort: AccountSort;
  onSort: (next: AccountSort) => void;
  onEdit: (account: AccountSummary) => void;
  onReassign: (account: AccountSummary) => void;
  selectableIds: string[];
  selection: ReturnType<typeof useRowSelection<AccountSummary>>;
  onArchive: (account: AccountSummary) => void;
  onUnarchive: (account: AccountSummary) => void;
  isVisible: (key: AccountColumnKey) => boolean;
}) {
  const showSelection = selectableIds.length > 0;
  const allSelected = showSelection && selection.count === selectableIds.length;
  const eligible = new Set(selectableIds);
  return (
    <div
      role="region"
      tabIndex={0}
      aria-label="Companies table"
      className="min-h-0 overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:flex-1 [&_[data-slot=table-container]]:overflow-visible! max-md:[&_td]:py-3"
    >
      <Table>
        <TableHeader>
          <TableRow className="border-border/60 hover:bg-transparent">
            {showSelection ? (
              <TableHead className={cn(HEAD, "w-10", EDGE_START)}>
                <Checkbox
                  aria-label="Select all companies on this page"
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
            {isVisible("website") ? (
              <TableHead className={HEAD}>Website</TableHead>
            ) : null}
            {isVisible("status") ? (
              <TableHead className={HEAD}>Status</TableHead>
            ) : null}
            {isVisible("owner") ? (
              <TableHead className={HEAD}>Assigned to</TableHead>
            ) : null}
            {isVisible("industry") ? (
              <TableHead className={HEAD}>Industry</TableHead>
            ) : null}
            {isVisible("city") ? (
              <TableHead className={HEAD}>City</TableHead>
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
          {accounts.map((account) => {
            const { actions } = account;
            const hasAction =
              actions.edit ||
              actions.reassign ||
              actions.archive ||
              actions.unarchive;
            const extraTags = account.tags.length - 2;
            return (
              <TableRow
                key={account.id}
                aria-selected={
                  showSelection ? selection.isSelected(account.id) : undefined
                }
                className={cn(
                  "h-11 border-border/60 hover:bg-muted/40",
                  selection.isSelected(account.id) && "bg-muted/60",
                )}
              >
                {showSelection ? (
                  <TableCell className={cn("w-10 py-0", EDGE_START)}>
                    {eligible.has(account.id) ? (
                      <Checkbox
                        aria-label={`Select ${account.name}`}
                        checked={selection.isSelected(account.id)}
                        onCheckedChange={(checked) =>
                          selection.toggle(account.id, checked)
                        }
                      />
                    ) : null}
                  </TableCell>
                ) : null}
                <TableCell className={cn("py-0", !showSelection && EDGE_START)}>
                  <Link
                    href={`/companies/${account.id}`}
                    title={account.name}
                    className="block max-w-64 truncate font-medium underline-offset-4 hover:underline"
                  >
                    {account.name}
                  </Link>
                </TableCell>
                {isVisible("website") ? (
                  <TableCell className="py-0">
                    {account.domain ? (
                      <span
                        title={account.domain}
                        className="block max-w-48 truncate text-muted-foreground"
                      >
                        {account.domain}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Not set</span>
                    )}
                  </TableCell>
                ) : null}
                {isVisible("status") ? (
                  <TableCell className="py-0">
                    <div className="flex items-center gap-1.5">
                      <AccountStatusBadge status={account.status} />
                      {account.archivedAt ? (
                        <Badge variant="outline">Archived</Badge>
                      ) : null}
                    </div>
                  </TableCell>
                ) : null}
                {isVisible("owner") ? (
                  <TableCell className="py-0">
                    <span
                      className="block max-w-40 truncate"
                      title={account.owner.name}
                    >
                      {account.owner.name}
                    </span>
                    {account.owner.isActive ? null : (
                      <span className="text-muted-foreground"> (inactive)</span>
                    )}
                  </TableCell>
                ) : null}
                {isVisible("industry") ? (
                  <TableCell className="py-0">
                    {industryLabel(account.industry) ?? (
                      <span className="text-muted-foreground">Not set</span>
                    )}
                  </TableCell>
                ) : null}
                {isVisible("city") ? (
                  <TableCell className="py-0">
                    {account.city ?? (
                      <span className="text-muted-foreground">Not set</span>
                    )}
                  </TableCell>
                ) : null}
                {isVisible("tags") ? (
                  <TableCell className="py-0">
                    <div className="flex items-center gap-1">
                      {account.tags.slice(0, 2).map((tag) => (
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
                      dateTime={account.updatedAt}
                      title={new Date(account.updatedAt).toLocaleString()}
                    >
                      {formatDistanceToNowStrict(new Date(account.updatedAt), {
                        addSuffix: true,
                      })}
                    </time>
                  </TableCell>
                ) : null}
                <TableCell className={cn("py-0", EDGE_END)}>
                  {hasAction ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Actions for ${account.name}`}
                          />
                        }
                      >
                        <HugeiconsIcon
                          icon={MoreHorizontalIcon}
                          strokeWidth={2}
                        />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-48">
                        <DropdownMenuGroup>
                          {actions.edit ? (
                            <DropdownMenuItem onClick={() => onEdit(account)}>
                              Edit
                            </DropdownMenuItem>
                          ) : null}
                          {actions.reassign ? (
                            <DropdownMenuItem
                              onClick={() => onReassign(account)}
                            >
                              Reassign
                            </DropdownMenuItem>
                          ) : null}
                          {actions.archive ? (
                            <DropdownMenuItem
                              variant="destructive"
                              onClick={() => onArchive(account)}
                            >
                              Archive
                            </DropdownMenuItem>
                          ) : null}
                          {actions.unarchive ? (
                            <DropdownMenuItem
                              onClick={() => onUnarchive(account)}
                            >
                              Unarchive
                            </DropdownMenuItem>
                          ) : null}
                        </DropdownMenuGroup>
                      </DropdownMenuContent>
                    </DropdownMenu>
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
