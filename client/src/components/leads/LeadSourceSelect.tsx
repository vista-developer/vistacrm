"use client";

import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useListLeadSourceOptionsQuery } from "@/store/api/leadSourcesApi";
import type { LeadSourceOption } from "@/types";

/**
 * Source picker: active sources in the order admins set, plus this lead's own source when it
 * has been deactivated (so editing never loses it). New leads cannot choose an inactive one.
 */
export function LeadSourceSelect({
  id,
  value,
  current,
  onChange,
  disabled,
  invalid,
  describedBy,
}: {
  id: string;
  value: string;
  /** The source the lead has now, offered even when inactive. */
  current?: LeadSourceOption | null;
  onChange: (sourceId: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
}) {
  const { data, isLoading, isError } = useListLeadSourceOptionsQuery();
  const active = data?.items.filter((s) => s.isActive) ?? [];
  const items = [
    ...active.map((s) => ({ value: s.id, label: s.name })),
    ...(current && !current.isActive && !active.some((s) => s.id === current.id)
      ? [{ value: current.id, label: `${current.name} (inactive)` }]
      : []),
  ];
  const available = items.length > 0;
  if (isLoading) return <Skeleton id={id} className="h-10 w-full" />;
  if (isError)
    return (
      <p id={describedBy} role="alert" className="text-sm text-destructive">
        Sources could not be loaded. Close and try again.
      </p>
    );
  if (!available)
    return (
      <p className="flex h-10 items-center text-sm text-muted-foreground">
        No active lead sources
      </p>
    );

  return (
    <Select
      value={value === "" ? null : value}
      items={items}
      disabled={disabled}
      onValueChange={(next) => {
        if (typeof next === "string") onChange(next);
      }}
    >
      <SelectTrigger
        id={id}
        className="w-full"
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
      >
        <SelectValue placeholder="Choose a source" />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
