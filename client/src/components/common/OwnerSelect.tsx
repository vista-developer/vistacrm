"use client";

import { useMemo, useState } from "react";
import { PersonSelect } from "@/components/common/PersonSelect";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useListAssigneeOptionsQuery } from "@/store/api/usersApi";
import type { AssigneeOption, HandOverEntity } from "@/types";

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
  modules: HandOverEntity[];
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
    <PersonSelect
      id={id}
      items={items}
      value={value}
      onChange={onChange}
      onSearchChange={setSearch}
      isFetching={isFetching}
      isError={isError}
      searching={Boolean(debounced)}
      emptyText="No one else you can assign to"
      disabled={disabled}
      invalid={invalid}
      describedBy={describedBy}
    />
  );
}
