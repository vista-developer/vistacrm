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
import { useListAccountOptionsQuery } from "@/store/api/accountsApi";
import type { ContactRole } from "@/types";

const NOUN = { singular: "contact", plural: "contacts" };

/** URL value of the company filter that means "contacts with no company". */
export const NO_COMPANY = "none";

export type ContactFilterValues = {
  /** Company ids, and `NO_COMPANY` for contacts with no company. */
  companies: string[];
  roles: ContactRole[];
  owners: string[];
  tags: string[];
  archived: boolean;
};

export type FilterNames = ReturnType<typeof useSelectedFilterNames>;

const ROLE_ITEMS: { value: ContactRole; label: string; param: string }[] = [
  { value: "PRIMARY", label: "Primary", param: "primary" },
  { value: "BILLING", label: "Billing", param: "billing" },
];

function isCompanyValue(value: string): boolean {
  return value === NO_COMPANY || isUuid(value);
}
function isRoleParam(value: string): boolean {
  return ROLE_ITEMS.some((r) => r.param === value);
}

/** Reads the filters from a URL query. Invalid and duplicate values are dropped. */
export function readContactFilters(
  params: URLSearchParams,
  canFilterByCompany: boolean,
): ContactFilterValues {
  return {
    // Without ACCOUNTS.view the company filter does not exist, so a stale URL value is ignored.
    companies: canFilterByCompany
      ? parseListParam(params.get("company"), isCompanyValue)
      : [],
    // The URL spells roles in lower case.
    roles: parseListParam(params.get("role"), isRoleParam).flatMap(
      (p) => ROLE_ITEMS.find((r) => r.param === p)?.value ?? [],
    ),
    owners: parseListParam(params.get("owner"), isUuid),
    tags: parseListParam(params.get("tag"), isUuid),
    archived: params.get("view") === "archived",
  };
}

/** Number of fields in use (not values). */
export function countActiveFilters(values: ContactFilterValues): number {
  return (
    [values.companies, values.roles, values.owners, values.tags].filter(
      (v) => v.length > 0,
    ).length + (values.archived ? 1 : 0)
  );
}

const ROLE_OPTIONS: SelectOption[] = ROLE_ITEMS.map((r) => ({
  value: r.param,
  label: r.label,
}));
const RECORD_OPTIONS: SelectOption[] = [
  { value: "active", label: "Active" },
  { value: "archived", label: "Archived" },
];

function roleLabel(param: string): string {
  return ROLE_ITEMS.find((r) => r.param === param)?.label ?? param;
}

/** Handlers for the five URL fields, naming picked values through `names.pick`. */
function useFieldHandlers(setParams: SetParams, names: FilterNames) {
  return {
    company: listFieldHandlers(setParams, "company", {
      accept: isCompanyValue,
      onPick: (id, label) => {
        if (id !== NO_COMPANY) names.pick("company", id, label);
      },
    }),
    role: listFieldHandlers(setParams, "role", { accept: isRoleParam }),
    owner: listFieldHandlers(setParams, "owner", {
      accept: isUuid,
      onPick: (id, label) => names.pick("owner", id, label),
    }),
    tag: listFieldHandlers(setParams, "tag", {
      accept: isUuid,
      onPick: (id, label) => names.pick("tag", id, label),
    }),
  };
}

function companyNameOf(names: FilterNames) {
  return (id: string) =>
    id === NO_COMPANY ? "No company" : names.companyName(id);
}

export function ContactFilterChips({
  values,
  names,
  setParams,
  onClearAll,
  className,
}: {
  values: ContactFilterValues;
  names: FilterNames;
  setParams: SetParams;
  onClearAll: () => void;
  className?: string;
}) {
  const fields = useFieldHandlers(setParams, names);
  const chips: FilterChip[] = [
    ...listFilterChips({
      key: "company",
      label: "Company",
      values: values.companies,
      nameOf: companyNameOf(names),
      ...fields.company,
    }),
    ...listFilterChips({
      key: "role",
      label: "Role",
      values: values.roles.map(
        (r) => ROLE_ITEMS.find((i) => i.value === r)?.param ?? r,
      ),
      nameOf: roleLabel,
      ...fields.role,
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
  const searching = search.trim() !== "";
  const items = (debounced ? found.data : base.data)?.items ?? [];

  const options: SelectOption[] = [];
  if (!searching) options.push({ value: NO_COMPANY, label: "No company" });
  for (const a of items) options.push({ value: a.id, label: a.name });

  return (
    <MultiFilterSelect
      label="Company"
      allLabel="All companies"
      options={options}
      selected={selected}
      nameOf={companyNameOf(names)}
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
export function ContactFilterFields({
  values,
  names,
  canFilterByCompany,
  showOwnerFilter,
  myId,
  setParams,
}: {
  values: ContactFilterValues;
  names: FilterNames;
  /** Needs `ACCOUNTS.view`; the company filter is hidden without it. */
  canFilterByCompany: boolean;
  showOwnerFilter: boolean;
  myId: string | undefined;
  setParams: SetParams;
}) {
  const fields = useFieldHandlers(setParams, names);
  return (
    <>
      {canFilterByCompany ? (
        <CompanySection
          selected={values.companies}
          names={names}
          handlers={fields.company}
        />
      ) : null}
      <MultiFilterSelect
        label="Role"
        allLabel="All roles"
        options={ROLE_OPTIONS}
        selected={values.roles.map(
          (r) => ROLE_ITEMS.find((i) => i.value === r)?.param ?? r,
        )}
        nameOf={roleLabel}
        onToggle={fields.role.onToggle}
        onClear={fields.role.onClear}
      />
      {showOwnerFilter ? (
        <OwnerFilterSelect
          module="CONTACTS"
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

export function ContactFilterPanel({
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
  values: ContactFilterValues;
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
      <ContactFilterFields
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

/** API values for the contact list filters (comma-joined). */
export function contactFilterApiParams(values: ContactFilterValues) {
  return {
    accountIds: joinListParam(values.companies.filter((c) => c !== NO_COMPANY)),
    noAccount: values.companies.includes(NO_COMPANY) ? true : undefined,
    roles: joinListParam(values.roles),
    ownerIds: joinListParam(values.owners),
    tagIds: joinListParam(values.tags),
  };
}

import type { ContactSort, ListContactsParams } from "@/types";
import { parseSortValue } from "@/lib/list-params";

export const CONTACT_SORTS: ContactSort[] = [
  "name",
  "-name",
  "updatedAt",
  "-updatedAt",
  "createdAt",
  "-createdAt",
];
export const CONTACT_DEFAULT_SORT: ContactSort = "name";
/** The longest search text the list and its export take. */
export const CONTACT_MAX_SEARCH = 120;

/** The sort in the URL, or the list's default when it is missing or unknown. */
export function parseContactSort(value: string | null): ContactSort {
  return parseSortValue(CONTACT_SORTS, value, CONTACT_DEFAULT_SORT);
}

/** The one place the list's query is made from its filters: the page and the export both call it. */
export function contactListApiParams(
  filters: ContactFilterValues,
  search: string,
  sort: string | null,
): Omit<ListContactsParams, "page" | "limit"> {
  return {
    search: search || undefined,
    ...contactFilterApiParams(filters),
    archived: filters.archived || undefined,
    sort: parseContactSort(sort),
  };
}
