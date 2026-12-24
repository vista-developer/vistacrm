"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDown01Icon, Copy01Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import {
  AUDIT_ENTITY_LABEL,
  isAuditUserField,
  auditActionLabel,
  auditFieldHref,
  auditFieldLabel,
  auditRecordHref,
} from "@/lib/audit-log";
import { fullDateTime } from "@/lib/relative-time";
import type { AuditEntity, AuditLogItem, AuditLogPage, AuditValue } from "@/types";

type People = AuditLogPage["people"];

const DASH = <span className="text-muted-foreground">—</span>;

function personName(id: string, people: People): string {
  const person = people[id];
  if (!person) return "Someone";
  return person.active ? person.name : `${person.name} (inactive)`;
}

function AuditValueView({
  entity,
  field,
  value,
  people,
}: {
  entity: AuditEntity;
  field: string;
  value: AuditValue;
  people: People;
}) {
  if (value === null || value === "" || (Array.isArray(value) && value.length === 0)) {
    return DASH;
  }
  if (typeof value === "boolean") return <>{value ? "Yes" : "No"}</>;
  if (typeof value === "number") {
    return <span className="tabular-nums">{value.toLocaleString("en")}</span>;
  }
  if (typeof value === "object" && !Array.isArray(value)) {
    return (
      <Collapsible>
        <CollapsibleTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="-ms-2 max-md:h-11"
            />
          }
        >
          Show details
          <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} data-icon="inline-end" />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <pre className="mt-1 rounded-lg bg-muted/60 p-2 text-xs whitespace-pre-wrap break-all">
            {value.json}
          </pre>
        </CollapsibleContent>
      </Collapsible>
    );
  }
  if (Array.isArray(value)) {
    return (
      <span className="break-words">
        {value
          .map((v) => (isAuditUserField(field, entity) ? personName(v, people) : v))
          .join(", ")}
      </span>
    );
  }
  if (isAuditUserField(field, entity)) return <>{personName(value, people)}</>;
  const href = auditFieldHref(field, value);
  if (href) {
    return (
      <Button
        variant="link"
        size="sm"
        nativeButton={false}
        className="h-auto p-0 max-md:min-h-11"
        render={<Link href={href} />}
      >
        Open {auditFieldLabel(field).toLowerCase()}
      </Button>
    );
  }
  return <span className="break-words">{value}</span>;
}

/**
 * One audit entry in a wide dialog: who, when and which record on top, then the changed fields
 * with the old and new value side by side. Height is capped, the footer stays put, and phones
 * get a full-screen dialog.
 */
export function AuditEntryDialog({
  item,
  people,
  open,
  onOpenChange,
  onExited,
  onShowRecord,
}: {
  item: AuditLogItem | null;
  people: People;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onExited: () => void;
  onShowRecord: (item: AuditLogItem) => void;
}) {
  const timeZone = useCompanyTimeZone();
  const [copying, setCopying] = useState(false);

  async function copyId(id: string) {
    setCopying(true);
    try {
      await navigator.clipboard.writeText(id);
      toast.success("Record id copied");
    } catch {
      toast.error("Could not copy. Select the id and copy it yourself.");
    } finally {
      setCopying(false);
    }
  }

  const href = item ? auditRecordHref(item.entity, item.entityId) : null;
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onExited();
      }}
    >
      <DialogContent className="max-h-[calc(100svh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 p-0 sm:max-w-2xl md:max-w-[min(64rem,calc(100vw-4rem))] max-md:inset-0 max-md:start-0 max-md:top-0 max-md:h-svh max-md:max-h-none max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none rtl:max-md:translate-x-0">
        {item ? (
          <>
            <DialogHeader className="px-6 pt-6 pb-4 pe-14">
              <DialogTitle>{auditActionLabel(item.action, item.entity)}</DialogTitle>
              <DialogDescription>
                {fullDateTime(item.at, timeZone)} ·{" "}
                {item.actor
                  ? `${item.actor.name}${item.actor.active ? "" : " (inactive)"}`
                  : "System"}
              </DialogDescription>
            </DialogHeader>

            <div className="flex min-h-0 flex-col gap-5 overflow-y-auto px-6 pb-4">
              <dl className="grid gap-x-6 gap-y-3 rounded-xl bg-muted/40 p-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted-foreground">Who</dt>
                  <dd>
                    {item.actor ? (
                      <>
                        {item.actor.name}
                        {item.actor.active ? null : (
                          <span className="text-muted-foreground"> (inactive)</span>
                        )}
                      </>
                    ) : (
                      <span className="text-muted-foreground">System</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">When</dt>
                  <dd className="tabular-nums">{fullDateTime(item.at, timeZone)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Record</dt>
                  <dd className="flex flex-wrap items-center gap-2">
                    {AUDIT_ENTITY_LABEL[item.entity]}
                    {href ? (
                      <Button
                        variant="link"
                        size="sm"
                        nativeButton={false}
                        className="h-auto p-0 max-md:min-h-11"
                        render={<Link href={href} />}
                      >
                        Open
                      </Button>
                    ) : null}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Record id</dt>
                  <dd className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs break-all">{item.entityId}</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="max-md:h-11"
                      disabled={copying}
                      aria-label="Copy record id"
                      onClick={() => void copyId(item.entityId)}
                    >
                      <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} data-icon="inline-start" />
                      Copy
                    </Button>
                  </dd>
                </div>
              </dl>

              <div>
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-auto p-0 max-md:min-h-11"
                  onClick={() => onShowRecord(item)}
                >
                  Show everything about this record
                </Button>
              </div>

              {item.changes.length === 0 ? (
                <p className="rounded-xl bg-muted/40 p-4 text-sm text-muted-foreground">
                  This entry has no field values.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-xl bg-muted/40">
                  <Table>
                    <TableHeader>
                      <TableRow className="border-border/60 hover:bg-transparent">
                        <TableHead className="ps-4">Field</TableHead>
                        <TableHead>Before</TableHead>
                        <TableHead className="pe-4">After</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {item.changes.map((change) => (
                        <TableRow key={change.field} className="border-border/60 align-top">
                          <TableCell className="ps-4 font-medium whitespace-normal">
                            {auditFieldLabel(change.field)}
                          </TableCell>
                          <TableCell className="max-w-80 whitespace-normal">
                            <AuditValueView
                              entity={item.entity}
                              field={change.field}
                              value={change.from}
                              people={people}
                            />
                          </TableCell>
                          <TableCell className="max-w-80 pe-4 whitespace-normal">
                            <AuditValueView
                              entity={item.entity}
                              field={change.field}
                              value={change.to}
                              people={people}
                            />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>

            <DialogFooter className="border-t border-border/60 px-6 py-4 max-md:flex-row max-md:justify-end">
              <Button
                type="button"
                variant="outline"
                className="max-md:h-11"
                onClick={() => onOpenChange(false)}
              >
                Close
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
