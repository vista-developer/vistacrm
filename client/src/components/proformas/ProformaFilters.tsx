"use client";

import {
  ActiveFilterChips,
  listFilterChips,
  type FilterChip,
} from "@/components/common/ActiveFilterChips";
import { FilterPanel } from "@/components/common/FilterPanel";
import type { SelectOption } from "@/components/common/FilterSelect";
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
import { PROFORMA_STATES, PROFORMA_STATE_LABEL } from "@/lib/proformas";
import type { ProformaState } from "@/types";

const NOUN = { singular: "proforma", plural: "proformas" };

export type ProformaFilterNames = ReturnType<typeof useSelectedFilterNames>;

export type ProformaFilterValues = {
  states: ProformaState[];
  owners: string[];
};

const STATE_OPTIONS: SelectOption[] = PROFORMA_STATES.map((value) => ({
  value,
  label: PROFORMA_STATE_LABEL[value],
}));

function isState(value: string): value is ProformaState {
  return (PROFORMA_STATES as string[]).includes(value);
}

/** Reads the filters from a URL query. Invalid and duplicate values are dropped. */
export function readProformaFilters(
  params: URLSearchParams,
  showOwnerFilter: boolean,
): ProformaFilterValues {
  return {
    states: parseListParam(params.get("status"), isState) as ProformaState[],
    // Own scope has no owner filter, so a stale URL value is ignored.
    owners: showOwnerFilter ? parseListParam(params.get("owner"), isUuid) : [],
  };
}

/** Number of fields in use (not values). */
export function countActiveProformaFilters(values: ProformaFilterValues): number {
  return (values.states.length > 0 ? 1 : 0) + (values.owners.length > 0 ? 1 : 0);
}

/** API values for the list filters. */
export function proformaFilterApiParams(values: ProformaFilterValues) {
  return {
    states: joinListParam(values.states),
    ownerIds: joinListParam(values.owners),
  };
}

function useFieldHandlers(setParams: SetParams, names: ProformaFilterNames) {
  return {
    status: listFieldHandlers(setParams, "status", { accept: isState }),
    owner: listFieldHandlers(setParams, "owner", {
      accept: isUuid,
      onPick: (id, label) => names.pick("owner", id, label),
    }),
  };
}

export function ProformaFilterChips({
  values,
  names,
  setParams,
  onClearAll,
  className,
}: {
  values: ProformaFilterValues;
  names: ProformaFilterNames;
  setParams: SetParams;
  onClearAll: () => void;
  className?: string;
}) {
  const fields = useFieldHandlers(setParams, names);
  const chips: FilterChip[] = [
    ...listFilterChips({
      key: "status",
      label: "Status",
      values: values.states,
      nameOf: (value) => PROFORMA_STATE_LABEL[value as ProformaState] ?? value,
      ...fields.status,
    }),
    ...listFilterChips({
      key: "owner",
      label: "Assigned to",
      values: values.owners,
      nameOf: names.ownerName,
      ...fields.owner,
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
export function ProformaFilterFields({
  values,
  names,
  showOwnerFilter,
  myId,
  setParams,
}: {
  values: ProformaFilterValues;
  names: ProformaFilterNames;
  showOwnerFilter: boolean;
  myId: string | undefined;
  setParams: SetParams;
}) {
  const fields = useFieldHandlers(setParams, names);
  return (
    <>
      <MultiFilterSelect
        label="Status"
        allLabel="All statuses"
        options={STATE_OPTIONS}
        selected={values.states}
        nameOf={(value) => PROFORMA_STATE_LABEL[value as ProformaState] ?? value}
        onToggle={fields.status.onToggle}
        onClear={fields.status.onClear}
      />
      {showOwnerFilter ? (
        <OwnerFilterSelect
          module="PROFORMAS"
          selected={values.owners}
          myId={myId}
          nameOf={names.ownerName}
          onToggle={fields.owner.onToggle}
          onClear={fields.owner.onClear}
        />
      ) : null}
    </>
  );
}

export function ProformaFilterPanel({
  values,
  names,
  showOwnerFilter,
  myId,
  total,
  isUpdating,
  setParams,
  onClearAll,
}: {
  values: ProformaFilterValues;
  names: ProformaFilterNames;
  showOwnerFilter: boolean;
  myId: string | undefined;
  total: number | undefined;
  isUpdating: boolean;
  setParams: SetParams;
  onClearAll: () => void;
}) {
  return (
    <FilterPanel
      activeCount={countActiveProformaFilters(values)}
      total={total}
      isUpdating={isUpdating}
      noun={NOUN}
      onClearAll={onClearAll}
    >
      <ProformaFilterFields
        values={values}
        names={names}
        showOwnerFilter={showOwnerFilter}
        myId={myId}
        setParams={setParams}
      />
    </FilterPanel>
  );
}

import type { ProformaSort, ListProformasParams } from "@/types";
import { parseSortValue } from "@/lib/list-params";

export const PROFORMA_SORTS: ProformaSort[] = [
  "number",
  "-number",
  "createdAt",
  "-createdAt",
  "dueOn",
  "-dueOn",
  "sentAt",
  "-sentAt",
];
export const PROFORMA_DEFAULT_SORT: ProformaSort = "-createdAt";
/** The longest search text the list and its export take. */
export const PROFORMA_MAX_SEARCH = 100;

/** The sort in the URL, or the list's default when it is missing or unknown. */
export function parseProformaSort(value: string | null): ProformaSort {
  return parseSortValue(PROFORMA_SORTS, value, PROFORMA_DEFAULT_SORT);
}

/** The one place the list's query is made from its filters: the page and the export both call it. */
export function proformaListApiParams(
  filters: ProformaFilterValues,
  search: string,
  sort: string | null,
): Omit<ListProformasParams, "page" | "limit"> {
  return {
    search: search || undefined,
    ...proformaFilterApiParams(filters),
    sort: parseProformaSort(sort),
  };
}
