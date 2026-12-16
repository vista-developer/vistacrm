"use client";

import { useMemo, useState } from "react";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useListAssigneeOptionsQuery } from "@/store/api/usersApi";
import type { AssigneeOption, ReassignEntity } from "@/types";

/**
 * Single-choice picker for the person who will own records (assign mode). Server search over
 * `GET /users/assignee-options`, which only returns people the server would accept for every
 * module in `modules`. Not the owner filter (`OwnerFilterSelect`).
 */
export function OwnerSelect({
  id,
  modules,
  excludeId,
  value,
  onChange,
  disabled,
  invalid,
  describedBy,
}: {
  id: string;
  modules: ReassignEntity[];
  /** Hides the current owner when every record shares one. */
  excludeId?: string;
  value: AssigneeOption | null;
  onChange: (next: AssigneeOption | null) => void;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
}) {
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim(), 300);
  const {
    currentData: data,
    isFetching,
    isError,
  } = useListAssigneeOptionsQuery({
    modules: modules.join(","),
    search: debounced || undefined,
    excludeId,
    limit: 20,
  });

  const items = useMemo(() => {
    const list = (data?.items ?? []).filter((u) => u.id !== excludeId);
    if (value && !list.some((u) => u.id === value.id)) list.unshift(value);
    return list;
  }, [data, excludeId, value]);

  return (
    <Combobox<AssigneeOption>
      items={items}
      value={value}
      filter={null}
      disabled={disabled}
      itemToStringLabel={(u) => u.name}
      isItemEqualToValue={(a, b) => a.id === b.id}
      onValueChange={(next) => onChange(next ?? null)}
      onInputValueChange={(text, details) => {
        if (details.reason === "input-change") setSearch(text);
        if (
          details.reason === "input-clear" ||
          details.reason === "clear-press"
        ) {
          setSearch("");
        }
      }}
    >
      <ComboboxInput
        id={id}
        placeholder="Search people"
        showClear={value !== null}
        disabled={disabled}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
      />
      <ComboboxContent>
        <ComboboxEmpty>
          {isFetching
            ? "Searching…"
            : isError
              ? "People could not be loaded."
              : debounced
                ? "No one found."
                : "No one else you can assign to"}
        </ComboboxEmpty>
        <ComboboxList>
          {(person: AssigneeOption) => (
            <ComboboxItem key={person.id} value={person}>
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{person.name}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {person.roleName}
                  {person.invited ? " · Invited" : null}
                </span>
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
