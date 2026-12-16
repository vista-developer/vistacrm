"use client";

import { useEffect, useId, useRef, useState } from "react";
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
import { cn } from "@/lib/utils";

export type SelectOption = {
  value: string;
  label: string;
  /** Extra text the client-side search also matches (for example a code). */
  keywords?: string;
};

/** Show the popup search only when a list has more options than this. */
export const SEARCH_THRESHOLD = 8;

export type FilterSelectSearch = {
  /** Current text. The parent owns it so it can query the server. */
  value: string;
  onChange: (value: string) => void;
  /** Whether the search box is shown (it always shows while `value` is not empty). */
  show: boolean;
  /** True when the parent already filters `options` (server search). False filters here by label. */
  serverSide: boolean;
  isFetching?: boolean;
  placeholder: string;
};

/**
 * The dropdown itself, without a label: an outline trigger showing the current choice. The popup is a single-choice listbox that scrolls (about 18rem max) with an optional
 * search box pinned above the list. Picking applies at once and closes the popup. A value
 * different from `defaultValue` gets `font-medium` and a stronger border, so state is not colour only.
 */
export function SelectCombobox({
  id,
  label,
  options,
  value,
  onChange,
  emphasized = false,
  className,
  search,
}: {
  id?: string;
  /** Extra trigger classes. */
  className?: string;
  /** Accessible name for the search box, and the trigger text when nothing is selected. */
  label: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  /** Strong border and `font-medium`, so a non-default choice is not shown by colour alone. */
  emphasized?: boolean;
  search?: FilterSelectSearch;
}) {
  const [open, setOpen] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);

  const text = search?.value ?? "";
  const searching = text.trim() !== "";
  const visible =
    search && !search.serverSide && searching
      ? options.filter((o) =>
          `${o.label} ${o.keywords ?? ""}`
            .toLowerCase()
            .includes(text.trim().toLowerCase()),
        )
      : options;
  const selected = options.find((o) => o.value === value) ?? null;

  // Bring the selected option into view when the popup opens.
  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      listRef.current
        ?.querySelector('[aria-selected="true"]')
        ?.scrollIntoView({ block: "nearest" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  return (
    <Combobox<SelectOption>
      items={visible}
      value={selected}
      open={open}
      filter={null}
      itemToStringLabel={(o) => o.label}
      isItemEqualToValue={(a, b) => a.value === b.value}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) search?.onChange("");
      }}
      onValueChange={(next) => {
        if (next) onChange(next.value);
        setOpen(false);
      }}
      onInputValueChange={(next, details) => {
        if (details.reason === "input-change") search?.onChange(next);
      }}
    >
      <ComboboxTrigger
        id={id}
        className={cn(
          buttonVariants({ variant: "outline" }),
          "w-full min-w-0 justify-between",
          emphasized ? "border-foreground/40 font-medium" : "font-normal",
          className,
        )}
      >
        <span className="truncate">{selected?.label ?? label}</span>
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
        <ComboboxList ref={listRef}>
          {(option: SelectOption) => (
            <ComboboxItem key={option.value || "__none"} value={option}>
              <span className="truncate">{option.label}</span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

/**
 * Compact filter dropdown: a small visible label above `SelectCombobox`. A value different from
 * `defaultValue` gets `font-medium` and a stronger border.
 */
export function FilterSelect({
  label,
  options,
  value,
  onChange,
  defaultValue = "",
  search,
}: {
  label: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  /** The value that means "no filter". */
  defaultValue?: string;
  search?: FilterSelectSearch;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <SelectCombobox
        id={id}
        label={label}
        options={options}
        value={value}
        onChange={onChange}
        emphasized={value !== defaultValue}
        search={search}
      />
    </div>
  );
}
