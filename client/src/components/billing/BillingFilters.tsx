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
  BILLING_CYCLE_STATUS_LABEL,
  BILLING_STATUS_FILTERS,
  DUE_FILTERS,
  DUE_FILTER_LABEL,
  TAX_INVOICE_FILTERS,
  TAX_INVOICE_FILTER_LABEL,
  type DueFilter,
  type TaxInvoiceFilter,
} from "@/lib/billing";
import { BILLING_INTERVAL_LABEL } from "@/lib/deals";
import { CLIENT_INTERVAL_ITEMS } from "@/lib/engagements";
import {
  isUuid,
  joinListParam,
  listFieldHandlers,
  parseListParam,
  type SetParams,
} from "@/lib/list-params";
import type { BillingCycleStatus, BillingInterval } from "@/types";

const NOUN = { singular: "period", plural: "periods" };

export type BillingFilterNames = ReturnType<typeof useSelectedFilterNames>;

export type BillingFilterValues = {
  statuses: BillingCycleStatus[];
  due: DueFilter[];
  owners: string[];
  intervals: BillingInterval[];
  taxInvoice: TaxInvoiceFilter[];
};

const statusOf = (value: string): value is BillingCycleStatus =>
  (BILLING_STATUS_FILTERS as string[]).includes(value);
const dueOf = (value: string): value is DueFilter =>
  (DUE_FILTERS as string[]).includes(value);
const taxOf = (value: string): value is TaxInvoiceFilter =>
  (TAX_INVOICE_FILTERS as string[]).includes(value);
const intervalOf = (value: string): value is BillingInterval =>
  CLIENT_INTERVAL_ITEMS.some((item) => item.value === value);

const STATUS_OPTIONS: SelectOption[] = BILLING_STATUS_FILTERS.map((value) => ({
  value,
  label: BILLING_CYCLE_STATUS_LABEL[value],
}));
const DUE_OPTIONS: SelectOption[] = DUE_FILTERS.map((value) => ({
  value,
  label: DUE_FILTER_LABEL[value],
}));
const TAX_OPTIONS: SelectOption[] = TAX_INVOICE_FILTERS.map((value) => ({
  value,
  label: TAX_INVOICE_FILTER_LABEL[value],
}));

const statusName = (v: string) =>
  BILLING_CYCLE_STATUS_LABEL[v as BillingCycleStatus] ?? v;
const dueName = (v: string) => DUE_FILTER_LABEL[v as DueFilter] ?? v;
const taxName = (v: string) => TAX_INVOICE_FILTER_LABEL[v as TaxInvoiceFilter] ?? v;
const intervalName = (v: string) =>
  BILLING_INTERVAL_LABEL[v as BillingInterval] ?? v;

/** Reads the filters from a URL query. Invalid and duplicate values are dropped. */
export function readBillingFilters(
  params: URLSearchParams,
  showOwnerFilter: boolean,
): BillingFilterValues {
  return {
    statuses: parseListParam(params.get("status"), statusOf) as BillingCycleStatus[],
    due: parseListParam(params.get("due"), dueOf) as DueFilter[],
    owners: showOwnerFilter ? parseListParam(params.get("owner"), isUuid) : [],
    intervals: parseListParam(params.get("billing"), intervalOf) as BillingInterval[],
    taxInvoice: parseListParam(params.get("tax"), taxOf) as TaxInvoiceFilter[],
  };
}

/** Number of fields in use (not values). */
export function countBillingFilters(values: BillingFilterValues): number {
  return [
    values.statuses,
    values.due,
    values.owners,
    values.intervals,
    values.taxInvoice,
  ].filter((list) => list.length > 0).length;
}

/** API values for the list and summary filters. */
export function billingFilterApiParams(values: BillingFilterValues) {
  return {
    statuses: joinListParam(values.statuses),
    due: joinListParam(values.due),
    ownerIds: joinListParam(values.owners),
    intervals: joinListParam(values.intervals),
    taxInvoice: joinListParam(values.taxInvoice),
  };
}

function useFieldHandlers(setParams: SetParams, names: BillingFilterNames) {
  return {
    status: listFieldHandlers(setParams, "status", { accept: statusOf }),
    due: listFieldHandlers(setParams, "due", { accept: dueOf }),
    owner: listFieldHandlers(setParams, "owner", {
      accept: isUuid,
      onPick: (id, label) => names.pick("owner", id, label),
    }),
    billing: listFieldHandlers(setParams, "billing", { accept: intervalOf }),
    tax: listFieldHandlers(setParams, "tax", { accept: taxOf }),
  };
}

export function BillingFilterChips({
  values,
  names,
  setParams,
  onClearAll,
  className,
}: {
  values: BillingFilterValues;
  names: BillingFilterNames;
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
      nameOf: statusName,
      ...fields.status,
    }),
    ...listFilterChips({
      key: "due",
      label: "When due",
      values: values.due,
      nameOf: dueName,
      ...fields.due,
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
      nameOf: intervalName,
      ...fields.billing,
    }),
    ...listFilterChips({
      key: "tax",
      label: "Tax invoice",
      values: values.taxInvoice,
      nameOf: taxName,
      ...fields.tax,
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

export function BillingFilterPanel({
  values,
  names,
  showOwnerFilter,
  myId,
  total,
  isUpdating,
  setParams,
  onClearAll,
}: {
  values: BillingFilterValues;
  names: BillingFilterNames;
  showOwnerFilter: boolean;
  myId: string | undefined;
  total: number | undefined;
  isUpdating: boolean;
  setParams: SetParams;
  onClearAll: () => void;
}) {
  const fields = useFieldHandlers(setParams, names);
  return (
    <FilterPanel
      activeCount={countBillingFilters(values)}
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
        nameOf={statusName}
        onToggle={fields.status.onToggle}
        onClear={fields.status.onClear}
      />
      <MultiFilterSelect
        label="When due"
        allLabel="Any time"
        options={DUE_OPTIONS}
        selected={values.due}
        nameOf={dueName}
        onToggle={fields.due.onToggle}
        onClear={fields.due.onClear}
      />
      {showOwnerFilter ? (
        <OwnerFilterSelect
          module="BILLING"
          selected={values.owners}
          myId={myId}
          nameOf={names.ownerName}
          onToggle={fields.owner.onToggle}
          onClear={fields.owner.onClear}
        />
      ) : null}
      <MultiFilterSelect
        label="Billing"
        allLabel="All billing types"
        options={CLIENT_INTERVAL_ITEMS}
        selected={values.intervals}
        nameOf={intervalName}
        onToggle={fields.billing.onToggle}
        onClear={fields.billing.onClear}
      />
      <MultiFilterSelect
        label="Tax invoice"
        allLabel="With or without"
        options={TAX_OPTIONS}
        selected={values.taxInvoice}
        nameOf={taxName}
        onToggle={fields.tax.onToggle}
        onClear={fields.tax.onClear}
      />
    </FilterPanel>
  );
}
