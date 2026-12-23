"use client";

import { useMemo, useState } from "react";
import { PersonSelect } from "@/components/common/PersonSelect";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useClientServiceAssigneeOptionsQuery } from "@/store/api/clientServicesApi";
import type { AssigneeOption } from "@/types";

/**
 * "Who does it" picker: people the server accepts for client service work, from
 * `GET /client-services/assignee-options`. No role is named anywhere; whoever the firm's roles
 * allow appears (today that includes salespeople, who also do the accounting and tax work).
 */
export function ClientServiceAssigneeSelect({
  id,
  excludeId,
  value,
  onChange,
  disabled,
  invalid,
  describedBy,
}: {
  id: string;
  /** Hides the current person when everything shares one. */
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
  } = useClientServiceAssigneeOptionsQuery({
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
      emptyText="No one else can be chosen"
      disabled={disabled}
      invalid={invalid}
      describedBy={describedBy}
    />
  );
}
