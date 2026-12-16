"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowDown01Icon,
  ArrowUp01Icon,
  ArrowUpDownIcon,
} from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { TableHead } from "@/components/ui/table";
import { cn } from "@/lib/utils";

/** Header cell classes shared by the dense list tables (sticky from `md`). */
export const TABLE_HEAD =
  "h-10 text-xs font-medium text-muted-foreground md:sticky md:top-0 md:z-10 md:bg-muted";
export const TABLE_EDGE_START = "ps-4 lg:ps-6";
export const TABLE_EDGE_END = "pe-4 lg:pe-6";

/**
 * Sortable column header. `sort` is the current value ("name" or "-name"); the next click on an
 * active ascending column sorts descending, anything else sorts ascending.
 */
export function SortHead<S extends string>({
  label,
  sortKey,
  sort,
  onSort,
  className,
}: {
  label: string;
  className?: string;
  sortKey: string;
  sort: S;
  onSort: (next: S) => void;
}) {
  const active = sort === sortKey || sort === `-${sortKey}`;
  const descending = sort === `-${sortKey}`;
  const next = (active && !descending ? `-${sortKey}` : sortKey) as S;
  return (
    <TableHead
      className={cn(TABLE_HEAD, className)}
      aria-sort={active ? (descending ? "descending" : "ascending") : "none"}
    >
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="-ms-[13px] text-xs text-muted-foreground"
        onClick={() => onSort(next)}
      >
        {label}
        <HugeiconsIcon
          icon={
            active
              ? descending
                ? ArrowDown01Icon
                : ArrowUp01Icon
              : ArrowUpDownIcon
          }
          strokeWidth={2}
          data-icon="inline-end"
          aria-hidden
        />
      </Button>
    </TableHead>
  );
}
