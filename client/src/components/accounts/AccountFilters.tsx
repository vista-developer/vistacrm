"use client";

import { useState } from "react";
import { ACCOUNT_STATUS_ITEMS } from "@/components/accounts/AccountStatusBadge";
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
import { FilterPanel } from "@/components/common/FilterPanel";
import { MultiFilterSelect } from "@/components/common/MultiFilterSelect";
import { OwnerFilterSelect } from "@/components/common/OwnerFilterSelect";
import { TagFilterSelect } from "@/components/common/TagFilterSelect";
import type { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import { ACCOUNT_INDUSTRIES, industryLabel } from "@/lib/constants";
import {
  isUuid,
  joinListParam,
  listFieldHandlers,
  parseListParam,
  type SetParams,
} from "@/lib/list-params";
import type { AccountStatus } from "@/types";

const NOUN = { singular: "company", plural: "companies" };

export type AccountFilterValues = {
  statuses: AccountStatus[];
  owners: string[];
  tags: string[];
  industries: string[];
  archived: boolean;
};

export type FilterNames = ReturnType<typeof useSelectedFilterNames>;

function isStatus(value: string): value is AccountStatus {
  return ACCOUNT_STATUS_ITEMS.some((s) => s.value === value);
}
function isIndustry(value: string): boolean {
  return ACCOUNT_INDUSTRIES.some((i) => i.value === value);
}

/** Reads the filters from a URL query. Invalid and duplicate values are dropped. */
export function readAccountFilters(
  params: URLSearchParams,
): AccountFilterValues {
  const statuses: AccountStatus[] = [];
  for (const value of parseListParam(params.get("status"), isStatus)) {
    if (isStatus(value)) statuses.push(value);
  }
  return {
    statuses,
    owners: parseListParam(params.get("owner"), isUuid),
    tags: parseListParam(params.get("tag"), isUuid),
    industries: parseListParam(params.get("industry"), isIndustry),
    archived: params.get("view") === "archived",
  };
}

/** Number of fields in use (not values). */
export function countActiveFilters(values: AccountFilterValues): number {
  return (
    [values.statuses, values.owners, values.tags, values.industries].filter(
      (v) => v.length > 0,
    ).length + (values.archived ? 1 : 0)
  );
}

/** API values for the company list filters (comma-joined). */
export function accountFilterApiParams(values: AccountFilterValues) {
  return {
    statuses: joinListParam(values.statuses),
    ownerIds: joinListParam(values.owners),
    tagIds: joinListParam(values.tags),
    industries: joinListParam(values.industries),
  };
}

const STATUS_OPTIONS: SelectOption[] = ACCOUNT_STATUS_ITEMS;
const INDUSTRY_OPTIONS: SelectOption[] = ACCOUNT_INDUSTRIES.map((i) => ({
  value: i.value,
  label: i.label,
}));
const RECORD_OPTIONS: SelectOption[] = [
  { value: "active", label: "Active" },
  { value: "archived", label: "Archived" },
];

function statusLabel(value: string): string {
  return ACCOUNT_STATUS_ITEMS.find((s) => s.value === value)?.label ?? value;
}
function industryName(value: string): string {
  return industryLabel(value) ?? "Other";
}

function useFieldHandlers(setParams: SetParams, names: FilterNames) {
  return {
    status: listFieldHandlers(setParams, "status", { accept: isStatus }),
    owner: listFieldHandlers(setParams, "owner", {
      accept: isUuid,
      onPick: (id, label) => names.pick("owner", id, label),
    }),
    tag: listFieldHandlers(setParams, "tag", {
      accept: isUuid,
      onPick: (id, label) => names.pick("tag", id, label),
    }),
    industry: listFieldHandlers(setParams, "industry", {
      accept: isIndustry,
    }),
  };
}

export function AccountFilterChips({
  values,
  names,
  setParams,
  onClearAll,
  className,
}: {
  values: AccountFilterValues;
  names: FilterNames;
  setParams: SetParams;
  onClearAll: () => void;
  className?: string;
}) {
  const fields = useFieldHandlers(setParams, names);
  const chips: FilterChip[] = [
    ...listFilterChips({
      key: "status",
      label: "Status",
      values: values.statuses,
      nameOf: statusLabel,
      ...fields.status,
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
    ...listFilterChips({
      key: "industry",
      label: "Industry",
      values: values.industries,
      nameOf: industryName,
      ...fields.industry,
    }),
  ];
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

function IndustrySection({
  selected,
  handlers,
}: {
  selected: string[];
  handlers: ReturnType<typeof listFieldHandlers>;
}) {
  const [search, setSearch] = useState("");
  return (
    <MultiFilterSelect
      label="Industry"
      allLabel="All industries"
      options={INDUSTRY_OPTIONS}
      selected={selected}
      nameOf={industryName}
      onToggle={handlers.onToggle}
      onClear={handlers.onClear}
      search={{
        value: search,
        onChange: setSearch,
        show: INDUSTRY_OPTIONS.length > SEARCH_THRESHOLD,
        serverSide: false,
        placeholder: "Search industries",
      }}
    />
  );
}

/** The filter fields without the panel around them: the list's panel and the export dialog both draw these. */
export function AccountFilterFields({
  values,
  names,
  showOwnerFilter,
  myId,
  setParams,
}: {
  values: AccountFilterValues;
  names: FilterNames;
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
        options={STATUS_OPTIONS}
        selected={values.statuses}
        nameOf={statusLabel}
        onToggle={fields.status.onToggle}
        onClear={fields.status.onClear}
      />
      {showOwnerFilter ? (
        <OwnerFilterSelect
          module="ACCOUNTS"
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
      <IndustrySection
        selected={values.industries}
        handlers={fields.industry}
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

export function AccountFilterPanel({
  values,
  names,
  showOwnerFilter,
  myId,
  total,
  isUpdating,
  setParams,
  onClearAll,
}: {
  values: AccountFilterValues;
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
      <AccountFilterFields
        values={values}
        names={names}
        showOwnerFilter={showOwnerFilter}
        myId={myId}
        setParams={setParams}
      />
    </FilterPanel>
  );
}

import type { AccountSort, ListAccountsParams } from "@/types";
import { parseSortValue } from "@/lib/list-params";

export const ACCOUNT_SORTS: AccountSort[] = [
  "name",
  "-name",
  "updatedAt",
  "-updatedAt",
  "createdAt",
  "-createdAt",
];
export const ACCOUNT_DEFAULT_SORT: AccountSort = "name";
/** The longest search text the list and its export take. */
export const ACCOUNT_MAX_SEARCH = 120;

/** The sort in the URL, or the list's default when it is missing or unknown. */
export function parseAccountSort(value: string | null): AccountSort {
  return parseSortValue(ACCOUNT_SORTS, value, ACCOUNT_DEFAULT_SORT);
}

/** The one place the list's query is made from its filters: the page and the export both call it. */
export function accountListApiParams(
  filters: AccountFilterValues,
  search: string,
  sort: string | null,
): Omit<ListAccountsParams, "page" | "limit"> {
  return {
    search: search || undefined,
    ...accountFilterApiParams(filters),
    archived: filters.archived || undefined,
    sort: parseAccountSort(sort),
  };
}
