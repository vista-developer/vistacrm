"use client";

import { useId, useState } from "react";
import { format } from "date-fns";
import {
  ActiveFilterChips,
  listFilterChips,
  type FilterChip,
} from "@/components/common/ActiveFilterChips";
import {
  FilterSelect,
  SEARCH_THRESHOLD,
  type SelectOption,
} from "@/components/common/FilterSelect";
import { DatePicker, parseDay } from "@/components/common/DatePicker";
import { FilterPanel } from "@/components/common/FilterPanel";
import { Label } from "@/components/ui/label";
import { MultiFilterSelect } from "@/components/common/MultiFilterSelect";
import { OwnerFilterSelect } from "@/components/common/OwnerFilterSelect";
import { TagFilterSelect } from "@/components/common/TagFilterSelect";
import type { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import {
  isUuid,
  joinListParam,
  listFieldHandlers,
  parseListParam,
  type SetParams,
} from "@/lib/list-params";
import { LEAD_STATUS_LABEL } from "@/lib/leads";
import { useListLeadSourceOptionsQuery } from "@/store/api/leadSourcesApi";
import type { LeadFollowUpFilter, LeadStatus } from "@/types";

const NOUN = { singular: "lead", plural: "leads" };

export type FilterNames = ReturnType<typeof useSelectedFilterNames>;

export type LeadFilterValues = {
  statuses: LeadStatus[];
  followUps: LeadFollowUpFilter[];
  sources: string[];
  owners: string[];
  tags: string[];
  /** Only automatic leads that wait to be assigned (feature 28). */
  needsAssigning: boolean;
  /** Added between, "YYYY-MM-DD" or "" when that end is open. */
  addedFrom: string;
  addedTo: string;
  archived: boolean;
};

const STATUS_ORDER: LeadStatus[] = [
  "NEW",
  "ATC",
  "CONTACTED",
  "QUALIFIED",
  "UNQUALIFIED",
  "JUNK",
  "CONVERTED",
];
/** The URL spells statuses in lower case ("atc"). */
const toParam = (status: LeadStatus) => status.toLowerCase();
const STATUS_OPTIONS: SelectOption[] = STATUS_ORDER.map((s) => ({
  value: toParam(s),
  label: LEAD_STATUS_LABEL[s],
}));
const FOLLOW_UP_ORDER: LeadFollowUpFilter[] = [
  "OVERDUE",
  "TODAY",
  "UPCOMING",
  "NONE",
];
const FOLLOW_UP_LABEL: Record<LeadFollowUpFilter, string> = {
  OVERDUE: "Overdue",
  TODAY: "Today",
  UPCOMING: "Upcoming",
  NONE: "None planned",
};
const FOLLOW_UP_OPTIONS: SelectOption[] = FOLLOW_UP_ORDER.map((f) => ({
  value: f.toLowerCase(),
  label: FOLLOW_UP_LABEL[f],
}));
const ASSIGN_OPTIONS: SelectOption[] = [
  { value: "needed", label: "Needs assigning" },
];
const isAssignParam = (value: string) => value === "needed";
const assignLabel = (param: string) =>
  ASSIGN_OPTIONS.find((o) => o.value === param)?.label ?? param;
const RECORD_OPTIONS: SelectOption[] = [
  { value: "active", label: "Active" },
  { value: "archived", label: "Archived" },
];

function isStatusParam(value: string): boolean {
  return STATUS_OPTIONS.some((o) => o.value === value);
}
function isFollowUpParam(value: string): boolean {
  return FOLLOW_UP_OPTIONS.some((o) => o.value === value);
}
function followUpLabel(param: string): string {
  return FOLLOW_UP_OPTIONS.find((o) => o.value === param)?.label ?? param;
}
function statusLabel(param: string): string {
  return STATUS_OPTIONS.find((o) => o.value === param)?.label ?? param;
}

const ADDED_PATTERN = /^(\d{4}-\d{2}-\d{2})?\.\.(\d{4}-\d{2}-\d{2})?$/;

/** `?added=FROM..TO` (either end may be empty). Bad dates, or an end before the start, are dropped. */
function readAdded(raw: string | null): { from: string; to: string } {
  const match = ADDED_PATTERN.exec(raw ?? "");
  const from = match?.[1] && parseDay(match[1]) ? match[1] : "";
  const to = match?.[2] && parseDay(match[2]) ? match[2] : "";
  if (from && to && to < from) return { from: "", to: "" };
  return { from, to };
}

/** The URL value for the Added filter; null when neither end is set. */
function writeAdded(from: string, to: string): string | null {
  return from || to ? `${from}..${to}` : null;
}

function addedText(from: string, to: string): string {
  const start = parseDay(from);
  const end = parseDay(to);
  if (start && end) {
    return start.getFullYear() === end.getFullYear()
      ? `${format(start, "d MMM")} – ${format(end, "d MMM yyyy")}`
      : `${format(start, "d MMM yyyy")} – ${format(end, "d MMM yyyy")}`;
  }
  if (start) return `from ${format(start, "d MMM yyyy")}`;
  if (end) return `until ${format(end, "d MMM yyyy")}`;
  return "";
}

/** Reads the filters from a URL query. Invalid and duplicate values are dropped. */
export function readLeadFilters(params: URLSearchParams): LeadFilterValues {
  const added = readAdded(params.get("added"));
  return {
    statuses: parseListParam(params.get("status"), isStatusParam).flatMap(
      (p) => STATUS_ORDER.find((s) => toParam(s) === p) ?? [],
    ),
    followUps: parseListParam(params.get("followup"), isFollowUpParam).flatMap(
      (p) => FOLLOW_UP_ORDER.find((f) => f.toLowerCase() === p) ?? [],
    ),
    sources: parseListParam(params.get("source"), isUuid),
    owners: parseListParam(params.get("owner"), isUuid),
    tags: parseListParam(params.get("tag"), isUuid),
    needsAssigning:
      parseListParam(params.get("assign"), isAssignParam).length > 0,
    addedFrom: added.from,
    addedTo: added.to,
    archived: params.get("view") === "archived",
  };
}

/** Number of fields in use (not values). */
export function countActiveFilters(values: LeadFilterValues): number {
  return (
    [
      values.statuses,
      values.followUps,
      values.sources,
      values.owners,
      values.tags,
    ].filter((v) => v.length > 0).length +
    (values.needsAssigning ? 1 : 0) +
    (values.addedFrom || values.addedTo ? 1 : 0) +
    (values.archived ? 1 : 0)
  );
}

/** API values for the lead list filters (comma-joined). */
export function leadFilterApiParams(values: LeadFilterValues) {
  return {
    statuses: joinListParam(values.statuses),
    followUps: joinListParam(values.followUps),
    sourceIds: joinListParam(values.sources),
    ownerIds: joinListParam(values.owners),
    tagIds: joinListParam(values.tags),
    needsAssigning: values.needsAssigning ? ("true" as const) : undefined,
    createdFrom: values.addedFrom || undefined,
    createdTo: values.addedTo || undefined,
  };
}

/** Source names (inactive ones marked) for options and chips. */
function useSourceNames() {
  const { data, isLoading } = useListLeadSourceOptionsQuery({
    includeInactive: true,
  });
  const items = data?.items ?? [];
  const options: SelectOption[] = items.map((s) => ({
    value: s.id,
    label: s.isActive ? s.name : `${s.name} (Inactive)`,
  }));
  const nameOf = (id: string): string =>
    options.find((o) => o.value === id)?.label ??
    (isLoading ? "Loading…" : "Selected source");
  return { options, nameOf };
}

function useFieldHandlers(setParams: SetParams, names: FilterNames) {
  return {
    status: listFieldHandlers(setParams, "status", { accept: isStatusParam }),
    followup: listFieldHandlers(setParams, "followup", {
      accept: isFollowUpParam,
    }),
    source: listFieldHandlers(setParams, "source", { accept: isUuid }),
    owner: listFieldHandlers(setParams, "owner", {
      accept: isUuid,
      onPick: (id, label) => names.pick("owner", id, label),
    }),
    tag: listFieldHandlers(setParams, "tag", {
      accept: isUuid,
      onPick: (id, label) => names.pick("tag", id, label),
    }),
    assign: listFieldHandlers(setParams, "assign", { accept: isAssignParam }),
  };
}

export function LeadFilterChips({
  values,
  names,
  setParams,
  onClearAll,
  className,
}: {
  values: LeadFilterValues;
  names: FilterNames;
  setParams: SetParams;
  onClearAll: () => void;
  className?: string;
}) {
  const fields = useFieldHandlers(setParams, names);
  const sources = useSourceNames();
  const chips: FilterChip[] = [
    ...listFilterChips({
      key: "status",
      label: "Status",
      values: values.statuses.map(toParam),
      nameOf: statusLabel,
      ...fields.status,
    }),
    ...listFilterChips({
      key: "followup",
      label: "Follow-up",
      values: values.followUps.map((f) => f.toLowerCase()),
      nameOf: followUpLabel,
      ...fields.followup,
    }),
    ...listFilterChips({
      key: "source",
      label: "Source",
      values: values.sources,
      nameOf: sources.nameOf,
      ...fields.source,
    }),
    ...listFilterChips({
      key: "owner",
      label: "Assigned to",
      values: values.owners,
      nameOf: names.ownerName,
      ...fields.owner,
    }),
    ...listFilterChips({
      key: "tag",
      label: "Tag",
      values: values.tags,
      nameOf: names.tagName,
      ...fields.tag,
    }),
  ];
  chips.push(
    ...listFilterChips({
      key: "assign",
      label: "Assignment",
      values: values.needsAssigning ? ["needed"] : [],
      nameOf: assignLabel,
      ...fields.assign,
    }),
  );
  if (values.addedFrom || values.addedTo) {
    chips.push({
      key: "added",
      label: `Added ${addedText(values.addedFrom, values.addedTo)}`,
      onRemove: () => setParams({ added: null }),
    });
  }
  if (values.archived) {
    chips.push({
      key: "view",
      label: "Records: Archived",
      onRemove: () => setParams({ view: null }),
    });
  }
  return (
    <ActiveFilterChips
      chips={chips}
      onClearAll={onClearAll}
      className={className}
    />
  );
}

/** Two date fields in one filter cell: leads added from one day to another, both included. */
function AddedBetween({
  from,
  to,
  setParams,
}: {
  from: string;
  to: string;
  setParams: SetParams;
}) {
  const id = useId();
  return (
    <div
      role="group"
      aria-labelledby={`${id}-title`}
      className="flex min-w-0 flex-col gap-1.5 sm:col-span-2"
    >
      <span id={`${id}-title`} className="text-xs text-muted-foreground">
        Added between
      </span>
      <div className="grid grid-cols-2 gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor={`${id}-from`} className="sr-only">
            Added from
          </Label>
          <DatePicker
            id={`${id}-from`}
            label="Added from"
            placeholder="From"
            value={from}
            max={to || undefined}
            onChange={(next) => setParams({ added: writeAdded(next, to) })}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor={`${id}-to`} className="sr-only">
            Added until
          </Label>
          <DatePicker
            id={`${id}-to`}
            label="Added until"
            placeholder="Until"
            value={to}
            min={from || undefined}
            onChange={(next) => setParams({ added: writeAdded(from, next) })}
          />
        </div>
      </div>
    </div>
  );
}

function SourceSection({
  options,
  selected,
  nameOf,
  handlers,
}: {
  options: SelectOption[];
  selected: string[];
  nameOf: (id: string) => string;
  handlers: ReturnType<typeof listFieldHandlers>;
}) {
  const [search, setSearch] = useState("");
  return (
    <MultiFilterSelect
      label="Source"
      allLabel="All sources"
      options={options}
      selected={selected}
      nameOf={nameOf}
      onToggle={handlers.onToggle}
      onClear={handlers.onClear}
      search={{
        value: search,
        onChange: setSearch,
        show: options.length > SEARCH_THRESHOLD,
        serverSide: false,
        placeholder: "Search sources",
      }}
    />
  );
}

/** The filter fields without the panel around them: the list's panel and the export dialog both draw these. */
export function LeadFilterFields({
  values,
  names,
  showOwnerFilter,
  myId,
  setParams,
}: {
  values: LeadFilterValues;
  names: FilterNames;
  showOwnerFilter: boolean;
  myId: string | undefined;
  setParams: SetParams;
}) {
  const fields = useFieldHandlers(setParams, names);
  const sources = useSourceNames();
  return (
    <>
      <MultiFilterSelect
        label="Status"
        allLabel="All statuses"
        options={STATUS_OPTIONS}
        selected={values.statuses.map(toParam)}
        nameOf={statusLabel}
        onToggle={fields.status.onToggle}
        onClear={fields.status.onClear}
      />
      <MultiFilterSelect
        label="Follow-up"
        allLabel="Any follow-up"
        options={FOLLOW_UP_OPTIONS}
        selected={values.followUps.map((f) => f.toLowerCase())}
        nameOf={followUpLabel}
        onToggle={fields.followup.onToggle}
        onClear={fields.followup.onClear}
      />
      <SourceSection
        options={sources.options}
        selected={values.sources}
        nameOf={sources.nameOf}
        handlers={fields.source}
      />
      {showOwnerFilter ? (
        <OwnerFilterSelect
          module="LEADS"
          selected={values.owners}
          myId={myId}
          nameOf={names.ownerName}
          onToggle={fields.owner.onToggle}
          onClear={fields.owner.onClear}
        />
      ) : null}
      <TagFilterSelect
        selected={values.tags}
        nameOf={names.tagName}
        onToggle={fields.tag.onToggle}
        onClear={fields.tag.onClear}
      />
      <MultiFilterSelect
        label="Assignment"
        allLabel="Any assignment"
        options={ASSIGN_OPTIONS}
        selected={values.needsAssigning ? ["needed"] : []}
        nameOf={assignLabel}
        onToggle={fields.assign.onToggle}
        onClear={fields.assign.onClear}
      />
      <AddedBetween
        from={values.addedFrom}
        to={values.addedTo}
        setParams={setParams}
      />
      <FilterSelect
        label="Records"
        options={RECORD_OPTIONS}
        value={values.archived ? "archived" : "active"}
        defaultValue="active"
        onChange={(next) =>
          setParams({ view: next === "archived" ? "archived" : null })
        }
      />
    </>
  );
}

export function LeadFilterPanel({
  values,
  names,
  showOwnerFilter,
  myId,
  total,
  isUpdating,
  setParams,
  onClearAll,
}: {
  values: LeadFilterValues;
  names: FilterNames;
  showOwnerFilter: boolean;
  myId: string | undefined;
  total: number | undefined;
  isUpdating: boolean;
  setParams: SetParams;
  onClearAll: () => void;
}) {
  return (
    <FilterPanel
      activeCount={countActiveFilters(values)}
      total={total}
      isUpdating={isUpdating}
      noun={NOUN}
      onClearAll={onClearAll}
    >
      <LeadFilterFields
        values={values}
        names={names}
        showOwnerFilter={showOwnerFilter}
        myId={myId}
        setParams={setParams}
      />
    </FilterPanel>
  );
}

import type { LeadSort, ListLeadsParams } from "@/types";
import { parseSortValue } from "@/lib/list-params";

export const LEAD_SORTS: LeadSort[] = [
  "name",
  "-name",
  "updatedAt",
  "-updatedAt",
  "createdAt",
  "-createdAt",
  "nextFollowUpAt",
  "-nextFollowUpAt",
];
export const LEAD_DEFAULT_SORT: LeadSort = "-createdAt";
/** The longest search text the list and its export take. */
export const LEAD_MAX_SEARCH = 120;

/** The sort in the URL, or the list's default when it is missing or unknown. */
export function parseLeadSort(value: string | null): LeadSort {
  return parseSortValue(LEAD_SORTS, value, LEAD_DEFAULT_SORT);
}

/** The one place the list's query is made from its filters: the page and the export both call it. */
export function leadListApiParams(
  filters: LeadFilterValues,
  search: string,
  sort: string | null,
): Omit<ListLeadsParams, "page" | "limit"> {
  return {
    search: search || undefined,
    ...leadFilterApiParams(filters),
    archived: filters.archived || undefined,
    sort: parseLeadSort(sort),
  };
}
