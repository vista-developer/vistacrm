"use client";

import { useId, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import type {
  FilterSelectSearch,
  SelectOption,
} from "@/components/common/FilterSelect";
import { MAX_FILTER_VALUES } from "@/lib/list-params";
import { cn } from "@/lib/utils";

/** Value of the "All ..." item. It is never sent to the URL. */
const ALL_VALUE = "__all";

/**
 * Filter dropdown that takes several values (any of them matches). Same trigger, popup, search
 * and size as `FilterSelect`. Base UI Combobox in `multiple` mode:
 * - The popup stays open while ticking and each tick applies at once. The search text stays.
 * - First item "All ..." clears the field and is ticked while nothing is chosen. It is hidden
 *   while searching.
 * - Values chosen when the popup opened are listed first, so the order does not jump.
 * - Base UI hands over the whole next array. Values chosen earlier that the current options do
 *   not list are still in `selected`, so a server search never drops them. Only the one value
 *   that was added or removed is reported, through `onToggle`.
 * - At `max` values the other options are disabled, with a short note.
 */
export function MultiFilterSelect({
  label,
  allLabel,
  options,
  selected,
  nameOf,
  onToggle,
  onClear,
  search,
  max = MAX_FILTER_VALUES,
}: {
  /** Visible label above the trigger, for example "Assigned to". */
  label: string;
  /** Text of the first item and of the trigger when nothing is chosen, for example "Anyone". */
  allLabel: string;
  /** Choosable options, without the "All" item. */
  options: SelectOption[];
  /** Chosen values, also those that `options` does not list. */
  selected: string[];
  /** Name of a chosen value that `options` does not list. */
  nameOf: (value: string) => string;
  /** One value was ticked (`on`) or unticked. `optionLabel` is its label for later naming. */
  onToggle: (value: string, on: boolean, optionLabel: string) => void;
  onClear: () => void;
  search?: FilterSelectSearch;
  max?: number;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  // What was chosen when the popup opened: listed first while it stays open.
  const [openedWith, setOpenedWith] = useState<string[]>([]);

  const text = search?.value ?? "";
  const searching = text.trim() !== "";
  const byValue = new Map(options.map((o) => [o.value, o]));
  const resolve = (value: string): SelectOption =>
    byValue.get(value) ?? { value, label: nameOf(value) };

  const allOption: SelectOption = { value: ALL_VALUE, label: allLabel };
  const items: SelectOption[] = searching
    ? search && !search.serverSide
      ? options.filter((o) =>
          `${o.label} ${o.keywords ?? ""}`
            .toLowerCase()
            .includes(text.trim().toLowerCase()),
        )
      : options
    : [
        allOption,
        ...openedWith.map(resolve),
        ...options.filter((o) => !openedWith.includes(o.value)),
      ];

  const value: SelectOption[] =
    selected.length === 0 ? [allOption] : selected.map(resolve);
  const valueIds = value.map((o) => o.value);
  const atLimit = selected.length >= max;

  const first = selected.length > 0 ? resolve(selected[0]).label : allLabel;
  const triggerText =
    selected.length > 1 ? `${first} +${selected.length - 1}` : first;
  const accessibleName = `${label}: ${triggerText}${
    selected.length > 1 ? `, ${selected.length} selected` : ""
  }`;

  function handleValueChange(next: SelectOption[]) {
    const nextIds = next.map((o) => o.value);
    const added = next.filter((o) => !valueIds.includes(o.value));
    const removed = value.filter((o) => !nextIds.includes(o.value));
    if (added.some((o) => o.value === ALL_VALUE)) {
      onClear();
      return;
    }
    for (const o of added) onToggle(o.value, true, o.label);
    for (const o of removed) {
      if (o.value !== ALL_VALUE) onToggle(o.value, false, o.label);
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <Combobox<SelectOption, true>
        multiple
        items={items}
        value={value}
        open={open}
        filter={null}
        inputValue={text}
        itemToStringLabel={(o) => o.label}
        isItemEqualToValue={(a, b) => a.value === b.value}
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen);
          if (nextOpen) setOpenedWith(selected);
          else search?.onChange("");
        }}
        onValueChange={handleValueChange}
        onInputValueChange={(next, details) => {
          // Base UI also clears the text after a tick; the search text stays until the popup closes.
          if (details.reason === "input-change") search?.onChange(next);
        }}
      >
        <ComboboxTrigger
          id={id}
          aria-label={accessibleName}
          className={cn(
            buttonVariants({ variant: "outline" }),
            "w-full min-w-0 justify-between",
            selected.length > 0
              ? "border-foreground/40 font-medium"
              : "font-normal",
          )}
        >
          <span className="truncate">{triggerText}</span>
        </ComboboxTrigger>
        <ComboboxContent align="start">
          {search && (search.show || searching) ? (
            <ComboboxInput
              autoFocus
              showTrigger={false}
              aria-label={`Search ${label.toLowerCase()}`}
              placeholder={search.placeholder}
            />
          ) : null}
          <ComboboxEmpty>
            {search?.isFetching ? "Searching…" : "No results"}
          </ComboboxEmpty>
          <ComboboxList>
            {(option: SelectOption) => (
              <ComboboxItem
                key={option.value}
                value={option}
                disabled={
                  atLimit &&
                  option.value !== ALL_VALUE &&
                  !selected.includes(option.value)
                }
              >
                <span className="truncate">{option.label}</span>
              </ComboboxItem>
            )}
          </ComboboxList>
          {atLimit ? (
            <p
              role="status"
              className="px-3 pt-1 pb-2 text-xs text-muted-foreground"
            >
              Limit of {max} reached. Untick one to add another.
            </p>
          ) : null}
        </ComboboxContent>
      </Combobox>
    </div>
  );
}
