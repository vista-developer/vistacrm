"use client";

import { useState } from "react";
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
import {
  DateRangeFilter,
  dateRangeText,
  readDateRange,
} from "@/components/common/DateRangeFilter";
import { FilterPanel } from "@/components/common/FilterPanel";
import { MultiFilterSelect } from "@/components/common/MultiFilterSelect";
import { OwnerFilterSelect } from "@/components/common/OwnerFilterSelect";
import { TagFilterSelect } from "@/components/common/TagFilterSelect";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import {
  FILTER_OPTIONS_LIMIT,
  type useSelectedFilterNames,
} from "@/hooks/useSelectedFilterNames";
import {
  isUuid,
  joinListParam,
  listFieldHandlers,
  parseListParam,
  type SetParams,
} from "@/lib/list-params";
import { DEAL_LOST_REASONS, DEAL_LOST_REASON_LABEL } from "@/lib/deals";
import { useListAccountOptionsQuery } from "@/store/api/accountsApi";
import { useListStageOptionsQuery } from "@/store/api/pipelinesApi";
import type { DealLostReason } from "@/types";

const NOUN = { singular: "deal", plural: "deals" };

export type FilterNames = ReturnType<typeof useSelectedFilterNames>;

export type DealFilterValues = {
  /** Stage ids. */
  stages: string[];
  companies: string[];
  owners: string[];
  tags: string[];
  archived: boolean;
  /** Created between, "YYYY-MM-DD" or "" when that end is open. */
  createdFrom: string;
  createdTo: string;
  /** Closed between, "YYYY-MM-DD" or "" when that end is open. */
  closedFrom: string;
  closedTo: string;
  lostReasons: DealLostReason[];
};

const reasonOf = (value: string): value is DealLostReason =>
  DEAL_LOST_REASONS.some((r) => r === value);
const REASON_OPTIONS: SelectOption[] = DEAL_LOST_REASONS.map((value) => ({
  value,
  label: DEAL_LOST_REASON_LABEL[value],
}));
const reasonName = (v: string) => DEAL_LOST_REASON_LABEL[v as DealLostReason] ?? v;

const RECORD_OPTIONS: SelectOption[] = [
  { value: "active", label: "Active" },
  { value: "archived", label: "Archived" },
];

/** Reads the filters from a URL query. Invalid and duplicate values are dropped. */
export function readDealFilters(
  params: URLSearchParams,
  canFilterByCompany: boolean,
): DealFilterValues {
  const created = readDateRange(params.get("created"));
  const closed = readDateRange(params.get("closed"));
  return {
    closedFrom: closed.from,
    closedTo: closed.to,
    lostReasons: parseListParam(params.get("reason"), reasonOf) as DealLostReason[],
    createdFrom: created.from,
    createdTo: created.to,
    stages: parseListParam(params.get("stage"), isUuid),
    // Without ACCOUNTS.view the company filter does not exist, so a stale URL value is ignored.
    companies: canFilterByCompany
      ? parseListParam(params.get("company"), isUuid)
      : [],
    owners: parseListParam(params.get("owner"), isUuid),
    tags: parseListParam(params.get("tag"), isUuid),
    archived: params.get("view") === "archived",
  };
}

/** Number of fields in use (not values). */
export function countActiveFilters(values: DealFilterValues): number {
  return (
    [values.stages, values.companies, values.owners, values.tags, values.lostReasons].filter(
      (v) => v.length > 0,
    ).length +
    (values.archived ? 1 : 0) +
    (values.createdFrom || values.createdTo ? 1 : 0) +
    (values.closedFrom || values.closedTo ? 1 : 0)
  );
}

/** API values for the deal list filters (comma-joined). */
export function dealFilterApiParams(values: DealFilterValues) {
  return {
    stageIds: joinListParam(values.stages),
    accountIds: joinListParam(values.companies),
    ownerIds: joinListParam(values.owners),
    tagIds: joinListParam(values.tags),
    createdFrom: values.createdFrom || undefined,
    createdTo: values.createdTo || undefined,
    closedFrom: values.closedFrom || undefined,
    closedTo: values.closedTo || undefined,
    lostReasons: joinListParam(values.lostReasons),
  };
}

/** Stage names for options and chips (the current stages, in order). */
function useStageNames() {
  const { data, isLoading } = useListStageOptionsQuery();
  const options: SelectOption[] = (data ?? []).map((s) => ({
    value: s.id,
    label: s.name,
  }));
  const nameOf = (id: string): string =>
    options.find((o) => o.value === id)?.label ??
    (isLoading ? "Loading…" : "Selected stage");
  return { options, nameOf };
}

function useFieldHandlers(setParams: SetParams, names: FilterNames) {
  return {
    stage: listFieldHandlers(setParams, "stage", { accept: isUuid }),
    company: listFieldHandlers(setParams, "company", {
      accept: isUuid,
      onPick: (id, label) => names.pick("company", id, label),
    }),
    owner: listFieldHandlers(setParams, "owner", {
      accept: isUuid,
      onPick: (id, label) => names.pick("owner", id, label),
    }),
    reason: listFieldHandlers(setParams, "reason", { accept: reasonOf }),
    tag: listFieldHandlers(setParams, "tag", {
      accept: isUuid,
      onPick: (id, label) => names.pick("tag", id, label),
    }),
  };
}

export function DealFilterChips({
  values,
  names,
  setParams,
  onClearAll,
  className,
}: {
  values: DealFilterValues;
  names: FilterNames;
  setParams: SetParams;
  onClearAll: () => void;
  className?: string;
}) {
  const fields = useFieldHandlers(setParams, names);
  const stages = useStageNames();
  const chips: FilterChip[] = [
    ...listFilterChips({
      key: "stage",
      label: "Stage",
      values: values.stages,
      nameOf: stages.nameOf,
      ...fields.stage,
    }),
    ...listFilterChips({
      key: "company",
      label: "Company",
      values: values.companies,
      nameOf: names.companyName,
      ...fields.company,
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
  if (values.createdFrom || values.createdTo) {
    chips.push({
      key: "created",
      label: `Created ${dateRangeText(values.createdFrom, values.createdTo)}`,
      onRemove: () => setParams({ created: null }),
    });
  }
  if (values.closedFrom || values.closedTo) {
    chips.push({
      key: "closed",
      label: `Closed ${dateRangeText(values.closedFrom, values.closedTo)}`,
      onRemove: () => setParams({ closed: null }),
    });
  }
  chips.push(
    ...listFilterChips({
      key: "reason",
      label: "Lost reason",
      values: values.lostReasons,
      nameOf: reasonName,
      ...fields.reason,
    }),
  );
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

function CompanySection({
  selected,
  names,
  handlers,
}: {
  selected: string[];
  names: FilterNames;
  handlers: ReturnType<typeof listFieldHandlers>;
}) {
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim(), 300);
  const base = useListAccountOptionsQuery({ limit: FILTER_OPTIONS_LIMIT });
  const found = useListAccountOptionsQuery(
    { search: debounced, limit: FILTER_OPTIONS_LIMIT },
    { skip: !debounced },
  );
  const items = (debounced ? found.data : base.data)?.items ?? [];
  const options: SelectOption[] = items.map((a) => ({
    value: a.id,
    label: a.name,
  }));

  return (
    <MultiFilterSelect
      label="Company"
      allLabel="All companies"
      options={options}
      selected={selected}
      nameOf={names.companyName}
      onToggle={handlers.onToggle}
      onClear={handlers.onClear}
      search={{
        value: search,
        onChange: setSearch,
        show: (base.data?.total ?? 0) > SEARCH_THRESHOLD,
        serverSide: true,
        isFetching: found.isFetching,
        placeholder: "Search companies",
      }}
    />
  );
}

/** The filter fields without the panel around them: the list's panel and the export dialog both draw these. */
export function DealFilterFields({
  values,
  names,
  canFilterByCompany,
  showOwnerFilter,
  myId,
  setParams,
}: {
  values: DealFilterValues;
  names: FilterNames;
  /** Needs `ACCOUNTS.view`; the company filter is hidden without it. */
  canFilterByCompany: boolean;
  showOwnerFilter: boolean;
  myId: string | undefined;
  setParams: SetParams;
}) {
  const fields = useFieldHandlers(setParams, names);
  const stages = useStageNames();
  return (
    <>
      <MultiFilterSelect
        label="Stage"
        allLabel="All stages"
        options={stages.options}
        selected={values.stages}
        nameOf={stages.nameOf}
        onToggle={fields.stage.onToggle}
        onClear={fields.stage.onClear}
      />
      {canFilterByCompany ? (
        <CompanySection
          selected={values.companies}
          names={names}
          handlers={fields.company}
        />
      ) : null}
      {showOwnerFilter ? (
        <OwnerFilterSelect
          module="DEALS"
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
      <DateRangeFilter
        title="Created between"
        verb="Created"
        param="created"
        from={values.createdFrom}
        to={values.createdTo}
        setParams={setParams}
      />
      <DateRangeFilter
        title="Closed between"
        verb="Closed"
        param="closed"
        from={values.closedFrom}
        to={values.closedTo}
        setParams={setParams}
      />
      <MultiFilterSelect
        label="Lost reason"
        allLabel="Any reason"
        options={REASON_OPTIONS}
        selected={values.lostReasons}
        nameOf={reasonName}
        onToggle={fields.reason.onToggle}
        onClear={fields.reason.onClear}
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

export function DealFilterPanel({
  values,
  names,
  canFilterByCompany,
  showOwnerFilter,
  myId,
  total,
  isUpdating,
  setParams,
  onClearAll,
}: {
  values: DealFilterValues;
  names: FilterNames;
  /** Needs `ACCOUNTS.view`; the company filter is hidden without it. */
  canFilterByCompany: boolean;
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
      <DealFilterFields
        values={values}
        names={names}
        canFilterByCompany={canFilterByCompany}
        showOwnerFilter={showOwnerFilter}
        myId={myId}
        setParams={setParams}
      />
    </FilterPanel>
  );
}
import type { DealSort, ListDealsParams } from "@/types";
import { parseSortValue } from "@/lib/list-params";

export const DEAL_SORTS: DealSort[] = [
  "title",
  "-title",
  "expectedCloseDate",
  "-expectedCloseDate",
  "updatedAt",
  "-updatedAt",
  "createdAt",
  "-createdAt",
];
export const DEAL_DEFAULT_SORT: DealSort = "-createdAt";
/** The longest search text the list and its export take. */
export const DEAL_MAX_SEARCH = 120;

/** The sort in the URL, or the list's default when it is missing or unknown. */
export function parseDealSort(value: string | null): DealSort {
  return parseSortValue(DEAL_SORTS, value, DEAL_DEFAULT_SORT);
}

/** The one place the list's query is made from its filters: the page and the export both call it. */
export function dealListApiParams(
  filters: DealFilterValues,
  search: string,
  sort: string | null,
): Omit<ListDealsParams, "page" | "limit"> {
  return {
    search: search || undefined,
    ...dealFilterApiParams(filters),
    archived: filters.archived || undefined,
    sort: parseDealSort(sort),
  };
}
