"use client";

import { useMemo, useState } from "react";
import { PersonSelect } from "@/components/common/PersonSelect";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useListFollowUpAssigneesQuery } from "@/store/api/followUpsApi";
import type { AssigneeOption, ReassignEntity } from "@/types";

/**
 * Who a follow-up on this record can be given to: only people the server would accept (active,
 * in the caller's scope, able to open the record). Search is done by the server.
 */
export function FollowUpAssigneeSelect({
  id,
  entity,
  recordId,
  value,
  onChange,
  disabled,
  invalid,
  describedBy,
}: {
  id: string;
  entity: ReassignEntity;
  recordId: string;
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
  } = useListFollowUpAssigneesQuery({
    entity,
    recordId,
    search: debounced || undefined,
    limit: 20,
  });

  const items = useMemo(() => {
    const list = [...(data?.items ?? [])];
    if (value && !list.some((u) => u.id === value.id)) list.unshift(value);
    return list;
  }, [data, value]);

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
      emptyText="No one else can be chosen"
      disabled={disabled}
      invalid={invalid}
      describedBy={describedBy}
    />
  );
}
