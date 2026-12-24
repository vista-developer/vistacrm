"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { effectiveColumns, lockedColumns } from "@/lib/export";
import type { ExportColumnInfo } from "@/types";

/**
 * The columns of an export file, ticked one by one, with All, None and Defaults. `columns` is the
 * registry the server sent with the row count, in file order. `chosen` is null while the person
 * has not touched the list (the defaults). A currency column whose money column is ticked stays
 * ticked and locked, because an amount alone means nothing.
 */
export function ExportColumnChecklist({
  columns,
  chosen,
  onChange,
  disabled,
}: {
  /** Undefined until the first count has answered. */
  columns: ExportColumnInfo[] | undefined;
  chosen: ReadonlySet<string> | null;
  onChange: (next: Set<string> | null) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const [find, setFind] = useState("");

  if (!columns) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading columns"
        className="flex flex-col gap-2"
      >
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </div>
    );
  }

  const ticked = effectiveColumns(columns, chosen);
  const locked = lockedColumns(columns, chosen);
  const needle = find.trim().toLowerCase();
  const shown = needle
    ? columns.filter((c) => c.label.toLowerCase().includes(needle))
    : columns;

  function toggle(key: string, on: boolean) {
    const next = new Set(ticked);
    if (on) next.add(key);
    else next.delete(key);
    onChange(next);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:max-w-64">
          <Label
            htmlFor={`${id}-find`}
            className="text-xs text-muted-foreground"
          >
            Find a column
          </Label>
          <Input
            id={`${id}-find`}
            type="search"
            value={find}
            disabled={disabled}
            className="max-md:h-11"
            onChange={(e) => setFind(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="max-md:h-11"
            disabled={disabled}
            onClick={() => onChange(new Set(columns.map((c) => c.key)))}
          >
            All
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="max-md:h-11"
            disabled={disabled}
            onClick={() => onChange(new Set())}
          >
            None
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="max-md:h-11"
            disabled={disabled}
            onClick={() => onChange(null)}
          >
            Defaults
          </Button>
        </div>
      </div>
      <p className="text-sm text-muted-foreground tabular-nums">
        {ticked.size} of {columns.length} columns
      </p>
      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">No column matches.</p>
      ) : (
        <ul className="grid gap-x-4 sm:grid-cols-2 2xl:grid-cols-3">
          {shown.map((column) => {
            const isLocked = locked.has(column.key);
            const boxId = `${id}-${column.key}`;
            return (
              <li
                key={column.key}
                className="flex min-h-8 items-center gap-2 max-md:min-h-11"
              >
                <Checkbox
                  id={boxId}
                  checked={ticked.has(column.key)}
                  disabled={disabled || isLocked}
                  onCheckedChange={(checked) => toggle(column.key, checked)}
                />
                <Label htmlFor={boxId} className="min-w-0 flex-1 font-normal">
                  <span className="truncate">{column.label}</span>
                  {isLocked ? (
                    <span className="text-xs text-muted-foreground">
                      Needed for amounts
                    </span>
                  ) : null}
                </Label>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
