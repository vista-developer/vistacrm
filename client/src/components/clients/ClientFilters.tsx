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
import { BILLING_INTERVAL_LABEL } from "@/lib/deals";
import {
  CLIENT_INTERVAL_ITEMS,
  CLIENT_STATUS_ITEMS,
  CLIENT_STATUS_LABEL,
} from "@/lib/engagements";
import {
  isUuid,
  joinListParam,
  listFieldHandlers,
  parseListParam,
  type SetParams,
} from "@/lib/list-params";
import type { BillingInterval, ClientStatus } from "@/types";

const NOUN = { singular: "client", plural: "clients" };

export type ClientFilterValues = {
  statuses: ClientStatus[];
  owners: string[];
  intervals: BillingInterval[];
};

type FilterNames = ReturnType<typeof useSelectedFilterNames>;

function isStatus(value: string): value is ClientStatus {
  return CLIENT_STATUS_ITEMS.some((s) => s.value === value);
}
function isInterval(value: string): value is BillingInterval {
  return CLIENT_INTERVAL_ITEMS.some((s) => s.value === value);
}

/** Reads the filters from a URL query. Invalid and duplicate values are dropped. */
export function readClientFilters(params: URLSearchParams): ClientFilterValues {
  return {
    statuses: parseListParam(params.get("status"), isStatus).filter(isStatus),
    owners: parseListParam(params.get("owner"), isUuid),
    intervals: parseListParam(params.get("billing"), isInterval).filter(
      isInterval,
    ),
  };
}

/** Number of fields in use (not values). */
export function countClientFilters(values: ClientFilterValues): number {
  return [values.statuses, values.owners, values.intervals].filter(
    (v) => v.length > 0,
  ).length;
}

export function clientFilterApiParams(values: ClientFilterValues) {
  return {
    statuses: joinListParam(values.statuses),
    ownerIds: joinListParam(values.owners),
    intervals: joinListParam(values.intervals),
  };
}

const STATUS_OPTIONS: SelectOption[] = CLIENT_STATUS_ITEMS;
const INTERVAL_OPTIONS: SelectOption[] = CLIENT_INTERVAL_ITEMS;

function useFieldHandlers(setParams: SetParams, names: FilterNames) {
  return {
    status: listFieldHandlers(setParams, "status", { accept: isStatus }),
    owner: listFieldHandlers(setParams, "owner", {
      accept: isUuid,
      onPick: (id, label) => names.pick("owner", id, label),
    }),
    billing: listFieldHandlers(setParams, "billing", { accept: isInterval }),
  };
}

export function ClientFilterChips({
  values,
  names,
  setParams,
  onClearAll,
  className,
}: {
  values: ClientFilterValues;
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
      nameOf: (v) => CLIENT_STATUS_LABEL[v as ClientStatus] ?? v,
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
      key: "billing",
      label: "Billing",
      values: values.intervals,
      nameOf: (v) => BILLING_INTERVAL_LABEL[v as BillingInterval] ?? v,
      ...fields.billing,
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

export function ClientFilterPanel({
  values,
  names,
  showOwnerFilter,
  showBillingFilter,
  myId,
  total,
  isUpdating,
  setParams,
  onClearAll,
}: {
  values: ClientFilterValues;
  names: FilterNames;
  showOwnerFilter: boolean;
  /** Needs BILLING view. */
  showBillingFilter: boolean;
  myId: string | undefined;
  total: number | undefined;
  isUpdating: boolean;
  setParams: SetParams;
  onClearAll: () => void;
}) {
  const fields = useFieldHandlers(setParams, names);
  return (
    <FilterPanel
      activeCount={countClientFilters(values)}
      total={total}
      isUpdating={isUpdating}
      noun={NOUN}
      onClearAll={onClearAll}
    >
      <MultiFilterSelect
        label="Status"
        allLabel="All statuses"
        options={STATUS_OPTIONS}
        selected={values.statuses}
        nameOf={(v) => CLIENT_STATUS_LABEL[v as ClientStatus] ?? v}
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
      {showBillingFilter ? (
        <MultiFilterSelect
          label="Billing"
          allLabel="All billing"
          options={INTERVAL_OPTIONS}
          selected={values.intervals}
          nameOf={(v) => BILLING_INTERVAL_LABEL[v as BillingInterval] ?? v}
          onToggle={fields.billing.onToggle}
          onClear={fields.billing.onClear}
        />
      ) : null}
    </FilterPanel>
  );
}
