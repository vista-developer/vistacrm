"use client";

import { UserAvatar } from "@/components/common/UserAvatar";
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
import { useListUserOptionsQuery } from "@/store/api/usersApi";
import type { UserOption } from "@/types";

/** Scoped user picker with server search. Used by the member picker. */
export function UserCombobox({
  id,
  value,
  onChange,
  excludeIds,
  placeholder = "Search users",
  disabled,
  invalid,
}: {
  id?: string;
  value: UserOption | null;
  onChange: (next: UserOption | null) => void;
  excludeIds?: string[];
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim(), 300);
  const { data, isFetching } = useListUserOptionsQuery({
    search: debounced || undefined,
    limit: 20,
  });

  const items = useMemo(() => {
    const exclude = new Set(excludeIds ?? []);
    const list = (data?.items ?? []).filter((u) => !exclude.has(u.id));
    if (value && !list.some((u) => u.id === value.id)) list.unshift(value);
    return list;
  }, [data, excludeIds, value]);

  return (
    <Combobox<UserOption>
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
        placeholder={placeholder}
        showClear={value !== null}
        disabled={disabled}
        aria-invalid={invalid ? true : undefined}
      />
      <ComboboxContent>
        <ComboboxEmpty>
          {isFetching ? "Searching…" : "No users found."}
        </ComboboxEmpty>
        <ComboboxList>
          {(user: UserOption) => (
            <ComboboxItem key={user.id} value={user}>
              <UserAvatar person={user} size="sm" decorative />
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{user.name}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {user.email}
                </span>
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
