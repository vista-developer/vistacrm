"use client";

import {
  ActiveFilterChips,
  listFilterChips,
  type FilterChip,
} from "@/components/common/ActiveFilterChips";
import { FilterSelect, type SelectOption } from "@/components/common/FilterSelect";
import {
  DateRangeFilter,
  dateRangeText,
  readDateRange,
} from "@/components/common/DateRangeFilter";
import { FilterPanel } from "@/components/common/FilterPanel";
import { MultiFilterSelect } from "@/components/common/MultiFilterSelect";
import { OwnerFilterSelect } from "@/components/common/OwnerFilterSelect";
import type { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import {
  isUuid,
  joinListParam,
  listFieldHandlers,
  parseListParam,
  type SetParams,
} from "@/lib/list-params";
import { FOLLOW_UP_TYPE_LABEL, FOLLOW_UP_TYPES } from "@/lib/follow-ups";
import type { FollowUpDueFilter, FollowUpType, FollowUpView } from "@/types";

const NOUN = { singular: "follow-up", plural: "follow-ups" };

type FilterNames = ReturnType<typeof useSelectedFilterNames>;

const VIEWS: { value: FollowUpView; label: string; param: string }[] = [
  { value: "DUE", label: "Due", param: "due" },
  { value: "UPCOMING", label: "Upcoming", param: "upcoming" },
  { value: "DONE", label: "Done", param: "done" },
  { value: "ALL", label: "All", param: "all" },
];
const VIEW_OPTIONS: SelectOption[] = VIEWS.map(({ param, label }) => ({
  value: param,
  label,
}));

export type FollowUpFilterValues = {
  /** Due unless chosen otherwise. */
  view: FollowUpView;
  types: FollowUpType[];
  assignees: string[];
  /** Only the late, only the due-today, or every open follow-up (the dashboard's links). */
  due: FollowUpDueFilter | null;
  /** Due between, "YYYY-MM-DD" or "" when that end is open. */
  dueFrom: string;
  dueTo: string;
};

const DUE_FILTERS: { value: FollowUpDueFilter; param: string; label: string }[] = [
  { value: "LATE", param: "late", label: "Late only" },
  { value: "TODAY", param: "today", label: "Due today" },
  { value: "OPEN", param: "open", label: "All open" },
];

/** The URL spells types in lower case ("call"). */
const toParam = (type: FollowUpType) => type.toLowerCase();
const TYPE_OPTIONS: SelectOption[] = FOLLOW_UP_TYPES.map((type) => ({
  value: toParam(type),
  label: FOLLOW_UP_TYPE_LABEL[type],
}));

function isTypeParam(value: string): boolean {
  return TYPE_OPTIONS.some((o) => o.value === value);
}
function typeLabel(param: string): string {
  return TYPE_OPTIONS.find((o) => o.value === param)?.label ?? param;
}

/** Reads the filters from a URL query. Invalid and duplicate values are dropped. */
export function readFollowUpFilters(
  params: URLSearchParams,
): FollowUpFilterValues {
  const dueBetween = readDateRange(params.get("due-between"));
  return {
    dueFrom: dueBetween.from,
    dueTo: dueBetween.to,
    view: VIEWS.find((v) => v.param === params.get("view"))?.value ?? "DUE",
    types: parseListParam(params.get("type"), isTypeParam).flatMap(
      (p) => FOLLOW_UP_TYPES.find((t) => toParam(t) === p) ?? [],
    ),
    assignees: parseListParam(params.get("assignee"), isUuid),
    due: DUE_FILTERS.find((d) => d.param === params.get("due"))?.value ?? null,
  };
}

/** Number of fields in use (not values). */
export function countActiveFilters(values: FollowUpFilterValues): number {
  return [
    values.view !== "DUE",
    values.types.length > 0,
    values.assignees.length > 0,
    values.due !== null,
    Boolean(values.dueFrom || values.dueTo),
  ].filter(Boolean).length;
}

/** API values for the follow-up list filters (comma-joined). */
export function followUpFilterApiParams(values: FollowUpFilterValues) {
  return {
    view: values.view,
    types: joinListParam(values.types),
    assigneeIds: joinListParam(values.assignees),
    due: values.due ?? undefined,
    dueFrom: values.dueFrom || undefined,
    dueTo: values.dueTo || undefined,
  };
}

/** Changes the view. The sort of one view means nothing in another, so it starts fresh. */
export function chooseFollowUpView(setParams: SetParams, param: string) {
  setParams({ view: param === "due" ? null : param, sort: null });
}

function useFieldHandlers(setParams: SetParams, names: FilterNames) {
  return {
    type: listFieldHandlers(setParams, "type", { accept: isTypeParam }),
    assignee: listFieldHandlers(setParams, "assignee", {
      accept: isUuid,
      onPick: (id, label) => names.pick("owner", id, label),
    }),
  };
}

export function FollowUpFilterChips({
  values,
  names,
  setParams,
  onClearAll,
  className,
}: {
  values: FollowUpFilterValues;
  names: FilterNames;
  setParams: SetParams;
  onClearAll: () => void;
  className?: string;
}) {
  const fields = useFieldHandlers(setParams, names);
  const view = VIEWS.find((v) => v.value === values.view);
  const due = DUE_FILTERS.find((d) => d.value === values.due);
  const chips: FilterChip[] = [
    ...(values.dueFrom || values.dueTo
      ? [
          {
            key: "due-between",
            label: `Due ${dateRangeText(values.dueFrom, values.dueTo)}`,
            onRemove: () => setParams({ "due-between": null }),
          },
        ]
      : []),
    ...(due
      ? [
          {
            key: "due",
            label: due.label,
            onRemove: () => setParams({ due: null }),
          },
        ]
      : []),
    ...(view && view.value !== "DUE"
      ? [
          {
            key: "view",
            label: `Show: ${view.label}`,
            onRemove: () => chooseFollowUpView(setParams, "due"),
          },
        ]
      : []),
    ...listFilterChips({
      key: "type",
      label: "Type",
      values: values.types.map(toParam),
      nameOf: typeLabel,
      ...fields.type,
    }),
    ...listFilterChips({
      key: "assignee",
      label: "Assigned to",
      values: values.assignees,
      nameOf: names.ownerName,
      ...fields.assignee,
    }),
  ];
  return (
    <ActiveFilterChips
      chips={chips}
      onClearAll={onClearAll}
      className={className}
    />
  );
}

/** The filter fields without the panel around them: the list's panel and the export dialog both draw these. */
export function FollowUpFilterFields({
  values,
  names,
  showAssigneeFilter,
  myId,
  setParams,
}: {
  values: FollowUpFilterValues;
  names: FilterNames;
  /** Only when the person's scope is wider than their own follow-ups. */
  showAssigneeFilter: boolean;
  myId: string | undefined;
  setParams: SetParams;
}) {
  const fields = useFieldHandlers(setParams, names);
  return (
    <>
      <FilterSelect
        label="Show"
        options={VIEW_OPTIONS}
        value={VIEWS.find((v) => v.value === values.view)?.param ?? "due"}
        defaultValue="due"
        onChange={(param) => chooseFollowUpView(setParams, param)}
      />
      <DateRangeFilter
        title="Due between"
        verb="Due"
        param="due-between"
        from={values.dueFrom}
        to={values.dueTo}
        setParams={setParams}
      />
      <MultiFilterSelect
        label="Type"
        allLabel="All types"
        options={TYPE_OPTIONS}
        selected={values.types.map(toParam)}
        nameOf={typeLabel}
        onToggle={fields.type.onToggle}
        onClear={fields.type.onClear}
      />
      {showAssigneeFilter ? (
        <OwnerFilterSelect
          module="TASKS"
          selected={values.assignees}
          myId={myId}
          nameOf={names.ownerName}
          onToggle={fields.assignee.onToggle}
          onClear={fields.assignee.onClear}
        />
      ) : null}
    </>
  );
}

export function FollowUpFilterPanel({
  values,
  names,
  showAssigneeFilter,
  myId,
  total,
  isUpdating,
  setParams,
  onClearAll,
}: {
  values: FollowUpFilterValues;
  names: FilterNames;
  /** Only when the person's scope is wider than their own follow-ups. */
  showAssigneeFilter: boolean;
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
      <FollowUpFilterFields
        values={values}
        names={names}
        showAssigneeFilter={showAssigneeFilter}
        myId={myId}
        setParams={setParams}
      />
    </FilterPanel>
  );
}
import type { FollowUpSort, ListFollowUpsParams } from "@/types";

const SORTS_OPEN: FollowUpSort[] = ["dueAt", "-dueAt"];
const SORTS_DONE: FollowUpSort[] = ["closedAt", "-closedAt"];
/** The longest search text the list and its export take. */
export const FOLLOW_UP_MAX_SEARCH = 120;

/** Open follow-ups sort by due time, finished ones by when they were closed. */
export function defaultFollowUpSort(view: FollowUpView): FollowUpSort {
  return view === "DONE" ? "-closedAt" : "dueAt";
}

/** The sort in the URL, or the view's default when it is missing or does not fit the view. */
export function parseFollowUpSort(value: string | null, view: FollowUpView): FollowUpSort {
  const allowed = view === "DONE" ? SORTS_DONE : SORTS_OPEN;
  return allowed.find((s) => s === value) ?? defaultFollowUpSort(view);
}

/** The one place the list's query is made from its filters: the page and the export both call it. */
export function followUpListApiParams(
  filters: FollowUpFilterValues,
  search: string,
  sort: string | null,
): Omit<ListFollowUpsParams, "page" | "limit"> {
  return {
    search: search || undefined,
    ...followUpFilterApiParams(filters),
    sort: parseFollowUpSort(sort, filters.view),
  };
}
