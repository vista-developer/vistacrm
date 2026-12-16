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
import { useListContactsQuery } from "@/store/api/contactsApi";

export type DealContactOption = { id: string; name: string };

/**
 * Single contact picker for a deal, with server search. It lists the contacts of one company and
 * stays disabled until a company is chosen. Needs CONTACTS view; without it the caller does not
 * draw it.
 */
export function DealContactSelect({
  id,
  accountId,
  value,
  onChange,
  disabled,
  invalid,
  describedBy,
  placeholder,
}: {
  id?: string;
  /** Empty: no company yet. */
  accountId: string | null;
  value: DealContactOption | null;
  onChange: (next: DealContactOption | null) => void;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  /** Shown while nothing is chosen and a company is set. */
  placeholder?: string;
}) {
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim(), 300);
  const { currentData, isFetching, isError } = useListContactsQuery(
    { accountIds: accountId ?? undefined, search: debounced || undefined, limit: 20 },
    { skip: !accountId },
  );

  const items = useMemo<DealContactOption[]>(() => {
    const list = (currentData?.items ?? []).map((c) => ({
      id: c.id,
      name: c.name,
    }));
    if (value && !list.some((c) => c.id === value.id)) list.unshift(value);
    return list;
  }, [currentData, value]);

  return (
    <Combobox<DealContactOption>
      items={items}
      value={value}
      filter={null}
      disabled={disabled || !accountId}
      itemToStringLabel={(c) => c.name}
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
        placeholder={
          accountId
            ? (placeholder ?? "Search contacts")
            : "Choose a company first"
        }
        showClear={value !== null}
        disabled={disabled || !accountId}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
      />
      <ComboboxContent>
        <ComboboxEmpty>
          {isFetching
            ? "Searching…"
            : isError
              ? "Contacts could not be loaded."
              : "No contacts for this company."}
        </ComboboxEmpty>
        <ComboboxList>
          {(contact: DealContactOption) => (
            <ComboboxItem key={contact.id} value={contact}>
              {contact.name}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
