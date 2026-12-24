"use client";

import Link from "next/link";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import {
  TABLE_EDGE_END as EDGE_END,
  TABLE_EDGE_START as EDGE_START,
  TABLE_HEAD as HEAD,
} from "@/components/common/SortHead";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import {
  AUDIT_ENTITY_LABEL,
  auditActionLabel,
  auditChangeSummary,
  auditRecordHref,
} from "@/lib/audit-log";
import { fullDateTime } from "@/lib/relative-time";
import { cn } from "@/lib/utils";
import type { AuditLogItem } from "@/types";

/** Dense, full-width list of audit rows. The When cell is the keyboard way in; the row opens it too. */
export function AuditLogTable({
  items,
  onOpen,
}: {
  items: AuditLogItem[];
  onOpen: (item: AuditLogItem) => void;
}) {
  const timeZone = useCompanyTimeZone();
  return (
    <div
      role="region"
      tabIndex={0}
      aria-label="Audit log table"
      className="overflow-x-auto outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring max-md:[&_td]:py-3"
    >
      <Table>
        <TableHeader>
          <TableRow className="border-border/60 hover:bg-transparent">
            <TableHead className={cn(HEAD, EDGE_START)}>When</TableHead>
            <TableHead className={HEAD}>Who</TableHead>
            <TableHead className={HEAD}>What</TableHead>
            <TableHead className={HEAD}>Record</TableHead>
            <TableHead className={cn(HEAD, EDGE_END)}>Changes</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => {
            const href = auditRecordHref(item.entity, item.entityId);
            const what = auditActionLabel(item.action, item.entity);
            return (
              <TableRow
                key={item.id}
                className="h-12 cursor-pointer border-border/60 hover:bg-muted/40"
                onClick={() => onOpen(item)}
              >
                <TableCell className={cn("py-0 whitespace-nowrap", EDGE_START)}>
                  <button
                    type="button"
                    className="rounded-sm text-start text-sm tabular-nums underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11"
                    onClick={(event) => {
                      event.stopPropagation();
                      onOpen(item);
                    }}
                  >
                    {fullDateTime(item.at, timeZone)}
                    <span className="sr-only">, open this entry</span>
                  </button>
                </TableCell>
                <TableCell className="py-1">
                  {item.actor ? (
                    <span title={item.actor.name} className="block max-w-48 truncate">
                      {item.actor.name}
                      {item.actor.active ? null : (
                        <span className="text-muted-foreground"> (inactive)</span>
                      )}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">System</span>
                  )}
                </TableCell>
                <TableCell className="py-1">
                  <span title={what} className="block max-w-72 truncate font-medium">
                    {what}
                  </span>
                </TableCell>
                <TableCell className="py-0 whitespace-nowrap">
                  <span className="inline-flex items-center gap-2">
                    {AUDIT_ENTITY_LABEL[item.entity]}
                    {href ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        nativeButton={false}
                        className="max-md:h-11"
                        render={<Link href={href} onClick={(e) => e.stopPropagation()} />}
                      >
                        Open
                        <span className="sr-only">
                          {" "}
                          {AUDIT_ENTITY_LABEL[item.entity].toLowerCase()}
                        </span>
                      </Button>
                    ) : null}
                  </span>
                </TableCell>
                <TableCell className={cn("py-1 text-muted-foreground", EDGE_END)}>
                  {auditChangeSummary(item)}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
