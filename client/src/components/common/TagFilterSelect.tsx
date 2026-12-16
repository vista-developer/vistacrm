"use client";

import { useState } from "react";
import {
  SEARCH_THRESHOLD,
  type SelectOption,
} from "@/components/common/FilterSelect";
import { MultiFilterSelect } from "@/components/common/MultiFilterSelect";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { FILTER_OPTIONS_LIMIT } from "@/hooks/useSelectedFilterNames";
import { useListTagOptionsQuery } from "@/store/api/tagsApi";

/** Tag filter dropdown for a list: All tags, then tags with server search. Several can be chosen. */
export function TagFilterSelect({
  selected,
  nameOf,
  onToggle,
  onClear,
}: {
  selected: string[];
  nameOf: (id: string) => string;
  onToggle: (id: string, on: boolean, label: string) => void;
  onClear: () => void;
}) {
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim(), 300);
  const base = useListTagOptionsQuery({ limit: FILTER_OPTIONS_LIMIT });
  const found = useListTagOptionsQuery(
    { search: debounced, limit: FILTER_OPTIONS_LIMIT },
    { skip: !debounced },
  );
  const items = (debounced ? found.data : base.data)?.items ?? [];
  const options: SelectOption[] = items.map((t) => ({
    value: t.id,
    label: t.name,
  }));

  return (
    <MultiFilterSelect
      label="Tag"
      allLabel="All tags"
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
        placeholder: "Search tags",
      }}
    />
  );
}
