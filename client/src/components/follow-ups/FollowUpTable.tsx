"use client";

import { useRef } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { NotSet } from "@/components/common/DetailFields";
import {
  SortHead,
  TABLE_EDGE_END as EDGE_END,
  TABLE_EDGE_START as EDGE_START,
  TABLE_HEAD as HEAD,
} from "@/components/common/SortHead";
import { FollowUpActionsMenu } from "@/components/follow-ups/FollowUpActionsMenu";
import { FollowUpDateBadge } from "@/components/follow-ups/FollowUpDateBadge";
import type { FollowUpHandlers } from "@/components/follow-ups/useFollowUpDialogs";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { entityHref } from "@/lib/activities";
import {
  FOLLOW_UP_ICON,
  FOLLOW_UP_OUTCOME_LABEL,
  FOLLOW_UP_RECORD_NOUN,
  followUpTitle,
} from "@/lib/follow-ups";
import { cn } from "@/lib/utils";
import type { FollowUpItem, FollowUpSort, FollowUpView } from "@/types";

export const FOLLOW_UP_COLUMNS = [
  { key: "step", label: "Plan step" },
  { key: "assignee", label: "Assigned to" },
  { key: "addedBy", label: "Added by" },
] as const;

export type FollowUpColumnKey = (typeof FOLLOW_UP_COLUMNS)[number]["key"];
export const FOLLOW_UP_COLUMN_KEYS = FOLLOW_UP_COLUMNS.map((c) => c.key);
/** People who only see their own follow-ups need not be told whose they are. */
export const FOLLOW_UP_HIDDEN_OWN: readonly FollowUpColumnKey[] = [
  "assignee",
  "addedBy",
];
export const FOLLOW_UP_HIDDEN_WIDE: readonly FollowUpColumnKey[] = ["addedBy"];

function FollowUpTableRow({
  item,
  view,
  handlers,
  isVisible,
}: {
  item: FollowUpItem;
  view: FollowUpView;
  handlers: FollowUpHandlers;
  isVisible: (key: FollowUpColumnKey) => boolean;
}) {
  const tick = useRef<HTMLSpanElement>(null);
  const title = followUpTitle(item);
  const done = item.status === "DONE";
  const tickable = item.status === "OPEN" && item.actions.edit;
  return (
    <TableRow className="h-14 border-border/60 hover:bg-muted/40">
      <TableCell className={cn("w-10 py-0 pe-2", EDGE_START)}>
        <Checkbox
          ref={tick}
          checked={done}
          disabled={!tickable}
          aria-label={`${done ? "Finished" : "Finish"}: ${title}`}
          onCheckedChange={() => handlers.finish(item, tick.current)}
        />
      </TableCell>
      <TableCell className="py-1 px-2">
        <div className="flex max-w-[7.5rem] items-center gap-2 sm:max-w-80">
          <HugeiconsIcon
            icon={FOLLOW_UP_ICON[item.type]}
            strokeWidth={2}
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground"
          />
          <span title={title} className="min-w-0 truncate font-medium">
            {title}
          </span>
        </div>
      </TableCell>
      <TableCell className="py-0 px-2 whitespace-nowrap">
        <FollowUpDateBadge
          dueAt={view === "DONE" ? (item.closedAt ?? item.dueAt) : item.dueAt}
          allDay={view === "DONE" ? undefined : item.allDay}
          status={item.status}
          closedAt={item.closedAt}
        />
      </TableCell>
      <TableCell className="py-0 px-2">
        {item.record ? (
          <div className="flex max-w-64 items-baseline gap-1.5">
            <span className="shrink-0 text-muted-foreground capitalize">
              {FOLLOW_UP_RECORD_NOUN[item.record.entity]}
            </span>
            <Link
              href={entityHref(item.record.entity, item.record.id)}
              title={item.record.name}
              className="min-w-0 truncate font-medium underline-offset-4 hover:underline"
            >
              {item.record.name}
            </Link>
          </div>
        ) : (
          <span className="whitespace-nowrap text-muted-foreground">
            Hidden from you
          </span>
        )}
      </TableCell>
      {isVisible("step") ? (
        <TableCell className="py-0 px-2 whitespace-nowrap">
          {item.plan ? (
            `${item.plan.step} of ${item.plan.total}`
          ) : (
            <span className="text-muted-foreground">Added by hand</span>
          )}
        </TableCell>
      ) : null}
      {view === "DONE" ? (
        <TableCell className="py-0 px-2 whitespace-nowrap">
          {item.outcome ? FOLLOW_UP_OUTCOME_LABEL[item.outcome] : <NotSet />}
        </TableCell>
      ) : null}
      {isVisible("assignee") ? (
        <TableCell className="py-0 px-2">
          <span className="block max-w-40 truncate" title={item.assignee.name}>
            {item.assignee.name}
            {item.assignee.isActive ? null : (
              <span className="text-muted-foreground"> (inactive)</span>
            )}
          </span>
        </TableCell>
      ) : null}
      {isVisible("addedBy") ? (
        <TableCell className="py-0 px-2">
          <span
            className="block max-w-40 truncate"
            title={item.createdBy?.name ?? "Follow-up plan"}
          >
            {item.createdBy?.name ?? "Follow-up plan"}
          </span>
        </TableCell>
      ) : null}
      <TableCell className={cn("py-0 ps-1 pe-3", EDGE_END)}>
        <FollowUpActionsMenu item={item} handlers={handlers} />
      </TableCell>
    </TableRow>
  );
}

/**
 * The follow-ups list: tick, follow-up, when it is due, the record (a link), the plan step and the
 * person. The Done view shows when it was finished and how it went instead.
 * Tick, title and date still fit at 390 px; the other columns scroll sideways.
 */
export function FollowUpTable({
  items,
  view,
  sort,
  onSort,
  isVisible,
  handlers,
}: {
  items: FollowUpItem[];
  view: FollowUpView;
  sort: FollowUpSort;
  onSort: (next: FollowUpSort) => void;
  isVisible: (key: FollowUpColumnKey) => boolean;
  handlers: FollowUpHandlers;
}) {
  return (
    <div
      role="region"
      tabIndex={0}
      aria-label="Follow-ups table"
      className="min-h-0 overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:flex-1 [&_[data-slot=table-container]]:overflow-visible! max-md:[&_td]:py-3"
    >
      <Table>
        <TableHeader>
          <TableRow className="border-border/60 hover:bg-transparent">
            <TableHead className={cn(HEAD, "w-10 pe-2", EDGE_START)}>
              <span className="sr-only">Finish</span>
            </TableHead>
            <TableHead className={cn(HEAD, "px-2")}>Follow-up</TableHead>
            {view === "DONE" ? (
              <SortHead
                label="Finished"
                sortKey="closedAt"
                sort={sort}
                onSort={onSort}
                className="px-2"
              />
            ) : (
              <SortHead
                label="Due"
                sortKey="dueAt"
                sort={sort}
                onSort={onSort}
                className="px-2"
              />
            )}
            <TableHead className={cn(HEAD, "px-2")}>Record</TableHead>
            {isVisible("step") ? (
              <TableHead className={cn(HEAD, "px-2")}>Plan step</TableHead>
            ) : null}
            {view === "DONE" ? (
              <TableHead className={cn(HEAD, "px-2")}>Outcome</TableHead>
            ) : null}
            {isVisible("assignee") ? (
              <TableHead className={cn(HEAD, "px-2")}>Assigned to</TableHead>
            ) : null}
            {isVisible("addedBy") ? (
              <TableHead className={cn(HEAD, "px-2")}>Added by</TableHead>
            ) : null}
            <TableHead className={cn(HEAD, "w-12 ps-1 pe-3", EDGE_END)}>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <FollowUpTableRow
              key={item.id}
              item={item}
              view={view}
              handlers={handlers}
              isVisible={isVisible}
            />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
