"use client";

import { useMemo, useRef, useState } from "react";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
} from "@/components/ui/combobox";
import { TagBadge } from "@/components/common/TagBadge";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { usePermission } from "@/hooks/usePermission";
import { useListTagOptionsQuery } from "@/store/api/tagsApi";
import { ACCOUNT_TAGS_MAX, TAG_NAME_MAX_LENGTH } from "@/lib/constants";
import { tagColorClass } from "@/lib/tag-colors";
import { cn } from "@/lib/utils";
import type { TagColor } from "@/types";

/** One chosen tag. `id: null` is a new name that does not exist yet (people who manage tags only). */
export type TagPickerValue = {
  id: string | null;
  name: string;
  color: TagColor | null;
};

/** Keeps the remove button of a coloured chip as readable as the chip text. */
const COLORED_CHIP_REMOVE =
  "**:data-[slot=combobox-chip-remove]:opacity-100! **:data-[slot=combobox-chip-remove]:hover:bg-foreground/10! **:data-[slot=combobox-chip-remove]:hover:text-current!";

function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** True when two lists hold the same tags: existing ones by id, new ones by name. */
export function sameTagValues(
  a: readonly TagPickerValue[],
  b: readonly TagPickerValue[],
): boolean {
  const key = (t: TagPickerValue) =>
    t.id ? `id:${t.id}` : `name:${t.name.trim().toLowerCase()}`;
  const left = a.map(key).sort();
  const right = b.map(key).sort();
  return left.length === right.length && left.every((k, i) => k === right[i]);
}

/** The `tagIds` and `tagNames` to send when the tags changed. */
export function toTagRequest(value: readonly TagPickerValue[]): {
  tagIds: string[];
  tagNames: string[];
} {
  return {
    tagIds: value.flatMap((t) => (t.id ? [t.id] : [])),
    tagNames: value.filter((t) => !t.id).map((t) => t.name),
  };
}

/**
 * Multi tag picker. Staff choose from existing tags (server search). Only someone who can manage
 * tags (`LEADS.configure`) also sees "Create tag" and can add a new name; for everyone else no
 * path (Enter, comma, blur, paste) adds free text. The API enforces the same rule.
 */
export function TagPicker({
  id,
  value,
  onChange,
  max = ACCOUNT_TAGS_MAX,
  noun = "company",
  disabled,
  invalid,
  describedBy,
}: {
  id?: string;
  value: TagPickerValue[];
  onChange: (tags: TagPickerValue[]) => void;
  max?: number;
  /** Singular record name for the limit note ("Up to 10 tags per company."). */
  noun?: string;
  disabled?: boolean;
  invalid?: boolean;
  /** Id of the error text, set as `aria-describedby` on the input. */
  describedBy?: string;
}) {
  const canCreate = usePermission("LEADS", "configure");
  const [search, setSearch] = useState("");
  const anchor = useRef<HTMLDivElement | null>(null);
  const typed = search
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, TAG_NAME_MAX_LENGTH);
  const debounced = useDebouncedValue(typed, 300);
  const { data, currentData, isFetching, isError } = useListTagOptionsQuery({
    search: debounced || undefined,
    limit: 20,
  });
  const options = useMemo(() => data?.items ?? [], [data]);
  // The result belongs to what is typed now: not while typing, fetching or failed.
  const settled =
    debounced === typed && !isFetching && currentData !== undefined;
  const full = value.length >= max;

  /** Every tag we can resolve a name to: the chosen ones first, then the loaded options. */
  const known = useMemo(() => {
    const map = new Map<string, TagPickerValue>();
    for (const t of value) map.set(t.name.trim().toLowerCase(), t);
    for (const o of options) {
      const key = o.name.trim().toLowerCase();
      if (!map.has(key)) map.set(key, { id: o.id, name: o.name, color: o.color });
    }
    return map;
  }, [options, value]);

  const items = useMemo(() => {
    const names: string[] = [];
    const add = (name: string) => {
      if (!names.some((n) => sameName(n, name))) names.push(name);
    };
    // Chosen tags stay in the list when nothing is typed; a search shows only its results.
    if (!typed) for (const t of value) add(t.name);
    for (const o of options) add(o.name);
    // A typed name is offered only to people who manage tags, and only once the search for it
    // has finished and found no tag of that name.
    if (canCreate && typed && settled && !known.has(typed.toLowerCase())) {
      add(typed);
    }
    return names;
  }, [canCreate, known, options, settled, typed, value]);

  const emptyText = isError
    ? "Tags could not be loaded."
    : !settled
      ? "Searching…"
      : typed
        ? canCreate
          ? "No tag matches."
          : "No tag matches. Ask an admin to add it."
        : canCreate
          ? "No tags yet. Type a name to create one."
          : "No tags yet. Ask an admin to add them.";

  return (
    <Combobox<string, true>
      multiple
      items={items}
      value={value.map((t) => t.name)}
      filter={null}
      disabled={disabled}
      inputValue={search}
      isItemEqualToValue={(a, b) => sameName(a, b)}
      onInputValueChange={(text) => setSearch(text)}
      onValueChange={(names) => {
        const next: TagPickerValue[] = [];
        for (const name of names) {
          // Picking an existing name always takes its id.
          const match = known.get(name.trim().toLowerCase());
          const tag: TagPickerValue = match ?? {
            id: null,
            name: name.trim().replace(/\s+/g, " "),
            color: null,
          };
          // Without the permission nothing new is ever added, whatever the control sent.
          if (tag.id === null && !canCreate) continue;
          if (tag.name === "") continue;
          const duplicate = next.some((t) =>
            tag.id && t.id ? t.id === tag.id : sameName(t.name, tag.name),
          );
          if (!duplicate) next.push(tag);
        }
        onChange(next.slice(0, max));
        setSearch("");
      }}
    >
      <ComboboxChips ref={anchor} aria-invalid={invalid ? true : undefined}>
        <ComboboxValue>
          {(names: string[]) => (
            <>
              {names.map((name) => {
                const tag = value.find((t) => sameName(t.name, name));
                return (
                  <ComboboxChip
                    key={name}
                    aria-label={`Tag ${name}`}
                    className={cn(
                      tag?.color && tagColorClass(tag.color),
                      tag?.color && COLORED_CHIP_REMOVE,
                    )}
                  >
                    {name}
                  </ComboboxChip>
                );
              })}
              <ComboboxChipsInput
                id={id}
                aria-describedby={describedBy}
                placeholder={
                  names.length === 0
                    ? canCreate
                      ? "Search or create tags"
                      : "Search tags"
                    : ""
                }
                maxLength={TAG_NAME_MAX_LENGTH}
              />
            </>
          )}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxContent anchor={anchor}>
        <ComboboxEmpty>{emptyText}</ComboboxEmpty>
        <ComboboxList>
          {(name: string) => {
            const tag = known.get(name.trim().toLowerCase());
            const selected = value.some((t) => sameName(t.name, name));
            return (
              <ComboboxItem
                key={name}
                value={name}
                disabled={full && !selected}
              >
                {tag ? (
                  <TagBadge
                    tag={{ name, color: tag.color }}
                    className="max-w-full"
                  />
                ) : (
                  `Create tag “${name}”`
                )}
              </ComboboxItem>
            );
          }}
        </ComboboxList>
      </ComboboxContent>
      {full ? (
        <p className="mt-1.5 text-xs text-muted-foreground">
          Up to {max} tags per {noun}.
        </p>
      ) : null}
    </Combobox>
  );
}
