"use client";

import {
  ActiveFilterChips,
  listFilterChips,
  type FilterChip,
} from "@/components/common/ActiveFilterChips";
import { FilterPanel } from "@/components/common/FilterPanel";
import {
  FilterSelect,
  type SelectOption,
} from "@/components/common/FilterSelect";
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
import { QUOTATION_STATUSES, STATUS_LABEL } from "@/lib/quotations";
import type { QuotationStatus } from "@/types";

const NOUN = { singular: "quotation", plural: "quotations" };

export type QuotationFilterNames = ReturnType<typeof useSelectedFilterNames>;

export type QuotationFilterValues = {
  statuses: QuotationStatus[];
  owners: string[];
  /** 7 or 30: sent and expiring within that many days. */
  expiring: 7 | 30 | null;
  /** Latest version of each deal (default) or every version. */
  allVersions: boolean;
};

const STATUS_OPTIONS: SelectOption[] = QUOTATION_STATUSES.map((value) => ({
  value,
  label: STATUS_LABEL[value],
}));

const EXPIRING_OPTIONS: SelectOption[] = [
  { value: "", label: "Any time" },
  { value: "7", label: "Within 7 days" },
  { value: "30", label: "Within 30 days" },
];

const VERSION_OPTIONS: SelectOption[] = [
  { value: "latest", label: "Latest version" },
  { value: "all", label: "All versions" },
];

function isStatus(value: string): value is QuotationStatus {
  return (QUOTATION_STATUSES as string[]).includes(value);
}

/** Reads the filters from a URL query. Invalid and duplicate values are dropped. */
export function readQuotationFilters(
  params: URLSearchParams,
  showOwnerFilter: boolean,
): QuotationFilterValues {
  const expiring = params.get("expiring");
  return {
    statuses: parseListParam(params.get("status"), isStatus) as QuotationStatus[],
    // Own scope has no owner filter, so a stale URL value is ignored.
    owners: showOwnerFilter ? parseListParam(params.get("owner"), isUuid) : [],
    expiring: expiring === "7" ? 7 : expiring === "30" ? 30 : null,
    allVersions: params.get("versions") === "all",
  };
}

/** Number of fields in use (not values). */
export function countActiveQuotationFilters(
  values: QuotationFilterValues,
): number {
  return (
    (values.statuses.length > 0 ? 1 : 0) +
    (values.owners.length > 0 ? 1 : 0) +
    (values.expiring ? 1 : 0) +
    (values.allVersions ? 1 : 0)
  );
}

/** API values for the list filters. */
export function quotationFilterApiParams(values: QuotationFilterValues) {
  return {
    statuses: joinListParam(values.statuses),
    ownerIds: joinListParam(values.owners),
    expiringWithinDays: values.expiring ?? undefined,
    versions: values.allVersions ? ("ALL" as const) : undefined,
  };
}

function useFieldHandlers(setParams: SetParams, names: QuotationFilterNames) {
  return {
    status: listFieldHandlers(setParams, "status", { accept: isStatus }),
    owner: listFieldHandlers(setParams, "owner", {
      accept: isUuid,
      onPick: (id, label) => names.pick("owner", id, label),
    }),
  };
}

export function QuotationFilterChips({
  values,
  names,
  setParams,
  onClearAll,
  className,
}: {
  values: QuotationFilterValues;
  names: QuotationFilterNames;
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
      nameOf: (value) => STATUS_LABEL[value as QuotationStatus] ?? value,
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
  if (values.expiring) {
    chips.push({
      key: "expiring",
      label: `Expiring: within ${values.expiring} days`,
      onRemove: () => setParams({ expiring: null }),
    });
  }
  if (values.allVersions) {
    chips.push({
      key: "versions",
      label: "Versions: All",
      onRemove: () => setParams({ versions: null }),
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

/** The filter fields without the panel around them: the list's panel and the export dialog both draw these. */
export function QuotationFilterFields({
  values,
  names,
  showOwnerFilter,
  myId,
  setParams,
}: {
  values: QuotationFilterValues;
  names: QuotationFilterNames;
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
        nameOf={(value) => STATUS_LABEL[value as QuotationStatus] ?? value}
        onToggle={fields.status.onToggle}
        onClear={fields.status.onClear}
      />
      {showOwnerFilter ? (
        <OwnerFilterSelect
          module="QUOTATIONS"
          selected={values.owners}
          myId={myId}
          nameOf={names.ownerName}
          onToggle={fields.owner.onToggle}
          onClear={fields.owner.onClear}
        />
      ) : null}
      <FilterSelect
        label="Expiring"
        options={EXPIRING_OPTIONS}
        value={values.expiring ? String(values.expiring) : ""}
        defaultValue=""
        onChange={(next) => setParams({ expiring: next || null })}
      />
      <FilterSelect
        label="Versions"
        options={VERSION_OPTIONS}
        value={values.allVersions ? "all" : "latest"}
        defaultValue="latest"
        onChange={(next) =>
          setParams({ versions: next === "all" ? "all" : null })
        }
      />
    </>
  );
}

export function QuotationFilterPanel({
  values,
  names,
  showOwnerFilter,
  myId,
  total,
  isUpdating,
  setParams,
  onClearAll,
}: {
  values: QuotationFilterValues;
  names: QuotationFilterNames;
  showOwnerFilter: boolean;
  myId: string | undefined;
  total: number | undefined;
  isUpdating: boolean;
  setParams: SetParams;
  onClearAll: () => void;
}) {
  return (
    <FilterPanel
      activeCount={countActiveQuotationFilters(values)}
      total={total}
      isUpdating={isUpdating}
      noun={NOUN}
      onClearAll={onClearAll}
    >
      <QuotationFilterFields
        values={values}
        names={names}
        showOwnerFilter={showOwnerFilter}
        myId={myId}
        setParams={setParams}
      />
    </FilterPanel>
  );
}

import type { QuotationSort, ListQuotationsParams } from "@/types";
import { parseSortValue } from "@/lib/list-params";

export const QUOTATION_SORTS: QuotationSort[] = [
  "number",
  "-number",
  "createdAt",
  "-createdAt",
  "validUntil",
  "-validUntil",
  "sentAt",
  "-sentAt",
];
export const QUOTATION_DEFAULT_SORT: QuotationSort = "-createdAt";
/** The longest search text the list and its export take. */
export const QUOTATION_MAX_SEARCH = 100;

/** The sort in the URL, or the list's default when it is missing or unknown. */
export function parseQuotationSort(value: string | null): QuotationSort {
  return parseSortValue(QUOTATION_SORTS, value, QUOTATION_DEFAULT_SORT);
}

/** The one place the list's query is made from its filters: the page and the export both call it. */
export function quotationListApiParams(
  filters: QuotationFilterValues,
  search: string,
  sort: string | null,
): Omit<ListQuotationsParams, "page" | "limit"> {
  return {
    search: search || undefined,
    ...quotationFilterApiParams(filters),
    sort: parseQuotationSort(sort),
  };
}
