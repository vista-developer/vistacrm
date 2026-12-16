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
import { useListAccountOptionsQuery } from "@/store/api/accountsApi";
import type { AccountOption } from "@/types";

/** Single company picker with server search (parent company). */
export function AccountSelect({
  id,
  value,
  onChange,
  excludeId,
  disabled,
  invalid,
  describedBy,
}: {
  id?: string;
  value: AccountOption | null;
  onChange: (next: AccountOption | null) => void;
  excludeId?: string;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
}) {
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim(), 300);
  const { data, isFetching } = useListAccountOptionsQuery({
    search: debounced || undefined,
    excludeId,
    limit: 20,
  });

  const items = useMemo(() => {
    const list = [...(data?.items ?? [])];
    if (value && !list.some((a) => a.id === value.id)) list.unshift(value);
    return list;
  }, [data, value]);

  return (
    <Combobox<AccountOption>
      items={items}
      value={value}
      filter={null}
      disabled={disabled}
      itemToStringLabel={(a) => a.name}
      isItemEqualToValue={(a, b) => a.id === b.id}
      onValueChange={(next) => onChange(next ?? null)}
      onInputValueChange={(text, details) => {
        if (details.reason === "input-change") setSearch(text);
        if (
          details.reason === "input-clear" ||
          details.reason === "clear-press"
        )
          setSearch("");
      }}
    >
      <ComboboxInput
        id={id}
        placeholder="Search companies"
        showClear={value !== null}
        disabled={disabled}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
      />
      <ComboboxContent>
        <ComboboxEmpty>
          {isFetching ? "Searching…" : "No results."}
        </ComboboxEmpty>
        <ComboboxList>
          {(account: AccountOption) => (
            <ComboboxItem key={account.id} value={account}>
              <span className="flex flex-col">
                <span>{account.name}</span>
                {account.domain ? (
                  <span className="text-xs text-muted-foreground">
                    {account.domain}
                  </span>
                ) : null}
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
