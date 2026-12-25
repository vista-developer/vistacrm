"use client";

import { UserAvatar } from "@/components/common/UserAvatar";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import type { AssigneeOption } from "@/types";

/**
 * Single-choice combobox for one person, with the search done by the caller (`onSearchChange` gets
 * what is typed; the caller debounces it, asks the server and passes the answer as `items`).
 * `OwnerSelect` and `FollowUpAssigneeSelect` are built on it.
 */
export function PersonSelect({
  id,
  items,
  value,
  onChange,
  onSearchChange,
  isFetching,
  isError,
  searching,
  emptyText,
  disabled,
  invalid,
  describedBy,
}: {
  id: string;
  items: AssigneeOption[];
  value: AssigneeOption | null;
  onChange: (next: AssigneeOption | null) => void;
  onSearchChange: (text: string) => void;
  isFetching: boolean;
  isError: boolean;
  /** Something is typed: the empty text then says nobody matches. */
  searching: boolean;
  /** Shown when nothing is typed and there is nobody to choose. */
  emptyText: string;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
}) {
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
        if (details.reason === "input-change") onSearchChange(text);
        if (
          details.reason === "input-clear" ||
          details.reason === "clear-press"
        ) {
          onSearchChange("");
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
              : searching
                ? "No one found."
                : emptyText}
        </ComboboxEmpty>
        <ComboboxList>
          {(person: AssigneeOption) => (
            <ComboboxItem key={person.id} value={person}>
              <UserAvatar person={person} size="sm" decorative />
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
