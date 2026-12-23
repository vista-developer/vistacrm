"use client";

import { useState } from "react";
import {
  SEARCH_THRESHOLD,
  type SelectOption,
} from "@/components/common/FilterSelect";
import { MultiFilterSelect } from "@/components/common/MultiFilterSelect";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { FILTER_OPTIONS_LIMIT } from "@/hooks/useSelectedFilterNames";
import { useListOwnerOptionsQuery } from "@/store/api/usersApi";
import type { PermissionModule } from "@/types";

/**
 * Assignment filter with Anyone, Me and people in scope for `module`.
 * Supports server search and selecting multiple people.
 */
export function OwnerFilterSelect({
  module,
  selected,
  myId,
  nameOf,
  onToggle,
  onClear,
  label = "Assigned to",
}: {
  module: PermissionModule;
  selected: string[];
  myId: string | undefined;
  nameOf: (id: string) => string;
  onToggle: (id: string, on: boolean, label: string) => void;
  onClear: () => void;
  /** Visible label; "Assigned to" unless the page says it another way ("Who does it"). */
  label?: string;
}) {
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim(), 300);
  const base = useListOwnerOptionsQuery({
    module,
    limit: FILTER_OPTIONS_LIMIT,
  });
  const found = useListOwnerOptionsQuery(
    { module, search: debounced, limit: FILTER_OPTIONS_LIMIT },
    { skip: !debounced },
  );
  const searching = search.trim() !== "";
  const source = debounced ? found.data : base.data;

  const options: SelectOption[] = [];
  if (!searching && myId) options.push({ value: myId, label: "Me" });
  for (const o of source?.items ?? []) {
    if (o.id === myId) continue;
    options.push({
      value: o.id,
      label: o.isActive ? o.name : `${o.name} (inactive)`,
    });
  }

  return (
    <MultiFilterSelect
      label={label}
      allLabel="Anyone"
      options={options}
      selected={selected}
      nameOf={nameOf}
      onToggle={onToggle}
      onClear={onClear}
      search={{
        value: search,
        onChange: setSearch,
        show: (base.data?.total ?? 0) > SEARCH_THRESHOLD,
        serverSide: true,
        isFetching: found.isFetching,
        placeholder: "Search people",
      }}
    />
  );
}
