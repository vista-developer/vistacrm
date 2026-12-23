"use client";

import Link from "next/link";
import { formatDistanceToNowStrict } from "date-fns";
import { HugeiconsIcon } from "@hugeicons/react";
import { Alert02Icon } from "@hugeicons/core-free-icons";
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
import { DealCatalogName } from "@/components/deals/DealCatalogName";
import { MoneyValue } from "@/components/common/MoneyValue";
import {
  SortHead,
  TABLE_EDGE_END as EDGE_END,
  TABLE_EDGE_START as EDGE_START,
  TABLE_HEAD as HEAD,
} from "@/components/common/SortHead";
import { TagBadge } from "@/components/common/TagBadge";
import {
  DealActionsMenu,
  hasDealAction,
  type DealRowHandlers,
} from "@/components/deals/DealActionsMenu";
import { StageBadge } from "@/components/pipelines/StageBadge";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import type { useRowSelection } from "@/hooks/useRowSelection";
import {
  NO_COMPANY_ACCESS,
  NO_CONTACT_ACCESS,
  formatDay,
  isOverdue,
} from "@/lib/deals";
import { cn } from "@/lib/utils";
import type { DealListItem, DealSort } from "@/types";

export const DEAL_COLUMNS = [
  { key: "company", label: "Company" },
  { key: "contact", label: "Contact" },
  { key: "stage", label: "Stage" },
  { key: "value", label: "Value" },
  { key: "close", label: "Expected close" },
  { key: "owner", label: "Assigned to" },
  { key: "tags", label: "Tags" },
  { key: "added", label: "Added" },
] as const;

export type DealColumnKey = (typeof DEAL_COLUMNS)[number]["key"];
export const DEAL_COLUMN_KEYS = DEAL_COLUMNS.map((c) => c.key);
/** Contact and tags are off until someone turns them on. */
export const DEAL_DEFAULT_HIDDEN: readonly DealColumnKey[] = [
  "contact",
  "tags",
];

export function DealTable({
  deals,
  sort,
  onSort,
  selectableIds,
  selection,
  isVisible,
  ...handlers
}: {
  deals: DealListItem[];
  sort: DealSort;
  onSort: (next: DealSort) => void;
  selectableIds: string[];
  selection: ReturnType<typeof useRowSelection<DealListItem>>;
  isVisible: (key: DealColumnKey) => boolean;
} & DealRowHandlers) {
  const today = useCompanyToday();
  const showSelection = selectableIds.length > 0;
  const allSelected = showSelection && selection.count === selectableIds.length;
  const eligible = new Set(selectableIds);
  return (
    <div
      role="region"
      tabIndex={0}
      aria-label="Deals table"
      className="min-h-0 overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:flex-1 [&_[data-slot=table-container]]:overflow-visible! max-md:[&_td]:py-3"
    >
      <Table>
        <TableHeader>
          <TableRow className="border-border/60 hover:bg-transparent">
            {showSelection ? (
              <TableHead className={cn(HEAD, "w-10", EDGE_START)}>
                <Checkbox
                  aria-label="Select all deals on this page"
                  checked={allSelected}
                  indeterminate={selection.count > 0 && !allSelected}
                  onCheckedChange={() =>
                    selection.toggleAll(!allSelected, selectableIds)
                  }
                />
              </TableHead>
            ) : null}
            <SortHead
              label="Deal"
              sortKey="title"
              sort={sort}
              onSort={onSort}
              className={showSelection ? undefined : EDGE_START}
            />
            {isVisible("company") ? (
              <TableHead className={HEAD}>Company</TableHead>
            ) : null}
            {isVisible("contact") ? (
              <TableHead className={HEAD}>Contact</TableHead>
            ) : null}
            {isVisible("stage") ? (
              <TableHead className={HEAD}>Stage</TableHead>
            ) : null}
            {isVisible("value") ? (
              // Not sortable: it would mix currencies and periods.
              <TableHead className={cn(HEAD, "text-end")}>Value</TableHead>
            ) : null}
            {isVisible("close") ? (
              <SortHead
                label="Expected close"
                sortKey="expectedCloseDate"
                sort={sort}
                onSort={onSort}
              />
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
          {deals.map((deal) => {
            const extraTags = deal.tags.length - 2;
            const overdue = isOverdue(
              deal.expectedCloseDate,
              deal.stage.type,
              Boolean(deal.archivedAt),
              today,
            );
            return (
              <TableRow
                key={deal.id}
                aria-selected={
                  showSelection ? selection.isSelected(deal.id) : undefined
                }
                className={cn(
                  "h-12 border-border/60 hover:bg-muted/40",
                  selection.isSelected(deal.id) && "bg-muted/60",
                )}
              >
                {showSelection ? (
                  <TableCell className={cn("w-10 py-0", EDGE_START)}>
                    {eligible.has(deal.id) ? (
                      <Checkbox
                        aria-label={`Select ${deal.title}`}
                        checked={selection.isSelected(deal.id)}
                        onCheckedChange={(checked) =>
                          selection.toggle(deal.id, checked)
                        }
                      />
                    ) : null}
                  </TableCell>
                ) : null}
                <TableCell className={cn("py-1", !showSelection && EDGE_START)}>
                  <div className="flex items-center gap-1.5">
                    <Link
                      href={`/deals/${deal.id}`}
                      title={deal.title}
                      className="block max-w-72 truncate font-medium underline-offset-4 hover:underline"
                    >
                      {deal.title}
                    </Link>
                    {deal.archivedAt ? (
                      <Badge variant="outline">Archived</Badge>
                    ) : null}
                  </div>
                  <DealCatalogName item={deal.catalogItem} className="max-w-72" />
                </TableCell>
                {isVisible("company") ? (
                  <TableCell className="py-0">
                    {deal.account ? (
                      <span
                        title={deal.account.name}
                        className="block max-w-48 truncate"
                      >
                        {deal.account.name}
                        {deal.account.archived ? (
                          <span className="text-muted-foreground">
                            {" "}
                            (archived)
                          </span>
                        ) : null}
                      </span>
                    ) : (
                      <span className="text-muted-foreground italic">
                        {NO_COMPANY_ACCESS}
                      </span>
                    )}
                  </TableCell>
                ) : null}
                {isVisible("contact") ? (
                  <TableCell className="py-0">
                    {deal.contact ? (
                      <span
                        title={deal.contact.name}
                        className="block max-w-48 truncate"
                      >
                        {deal.contact.name}
                        {deal.contact.archived ? (
                          <span className="text-muted-foreground">
                            {" "}
                            (archived)
                          </span>
                        ) : null}
                      </span>
                    ) : deal.contactHidden ? (
                      <span className="text-muted-foreground italic">
                        {NO_CONTACT_ACCESS}
                      </span>
                    ) : (
                      <NotSet />
                    )}
                  </TableCell>
                ) : null}
                {isVisible("stage") ? (
                  <TableCell className="py-0">
                    <StageBadge
                      name={deal.stage.name}
                      type={deal.stage.type}
                      className="flex w-fit"
                    />
                  </TableCell>
                ) : null}
                {isVisible("value") ? (
                  <TableCell className="py-0 text-end">
                    <MoneyValue
                      amount={deal.amount}
                      currency={deal.currency}
                      interval={deal.billingInterval}
                      vatMode={deal.amount === null ? undefined : deal.vatMode}
                      empty="No value yet"
                    />
                  </TableCell>
                ) : null}
                {isVisible("close") ? (
                  <TableCell className="py-0 whitespace-nowrap">
                    {deal.expectedCloseDate ? (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1",
                          overdue && "font-medium text-destructive",
                        )}
                      >
                        {overdue ? (
                          <HugeiconsIcon
                            icon={Alert02Icon}
                            strokeWidth={2}
                            aria-hidden
                            className="size-3.5"
                          />
                        ) : null}
                        <time dateTime={deal.expectedCloseDate}>
                          {formatDay(deal.expectedCloseDate)}
                        </time>
                        {overdue ? <span>Overdue</span> : null}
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
                      title={deal.owner.name}
                    >
                      {deal.owner.name}
                      {deal.owner.isActive ? null : (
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
                      {deal.tags.slice(0, 2).map((tag) => (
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
                      dateTime={deal.createdAt}
                      title={new Date(deal.createdAt).toLocaleString()}
                    >
                      {formatDistanceToNowStrict(new Date(deal.createdAt), {
                        addSuffix: true,
                      })}
                    </time>
                  </TableCell>
                ) : null}
                <TableCell className={cn("py-0", EDGE_END)}>
                  {hasDealAction(deal) ? (
                    <DealActionsMenu deal={deal} {...handlers} />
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
