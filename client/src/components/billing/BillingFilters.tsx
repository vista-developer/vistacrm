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
import { useListCurrencyOptionsQuery } from "@/store/api/settingsApi";
import type { BillingCycleStatus, BillingInterval } from "@/types";

const NOUN = { singular: "period", plural: "periods" };

export type BillingFilterNames = ReturnType<typeof useSelectedFilterNames>;

export type BillingFilterValues = {
  statuses: BillingCycleStatus[];
  due: DueFilter[];
  owners: string[];
  intervals: BillingInterval[];
  taxInvoice: TaxInvoiceFilter[];
  /** Currency codes (the reports open the list in one currency). */
  currencies: string[];
  /** Company ids (set by links, such as the Money report's "Who owes most"). */
  companies: string[];
};

const isCurrency = (value: string) => /^[A-Z]{3}$/.test(value);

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
    currencies: parseListParam(params.get("currency"), isCurrency),
    companies: parseListParam(params.get("company"), isUuid),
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
    values.currencies,
    values.companies,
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
    currencies: joinListParam(values.currencies),
    accountIds: joinListParam(values.companies),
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
    currency: listFieldHandlers(setParams, "currency", { accept: isCurrency }),
    company: listFieldHandlers(setParams, "company", { accept: isUuid }),
  };
}

export function BillingFilterChips({
  values,
  names,
  setParams,
  onClearAll,
  companyName,
  className,
}: {
  values: BillingFilterValues;
  names: BillingFilterNames;
  setParams: SetParams;
  onClearAll: () => void;
  /** Name of a chosen company, from the rows on screen. */
  companyName: (id: string) => string;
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
    ...listFilterChips({
      key: "currency",
      label: "Currency",
      values: values.currencies,
      nameOf: (v) => v,
      ...fields.currency,
    }),
    ...listFilterChips({
      key: "company",
      label: "Company",
      values: values.companies,
      nameOf: companyName,
      ...fields.company,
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
export function BillingFilterFields({
  values,
  names,
  showOwnerFilter,
  myId,
  setParams,
}: {
  values: BillingFilterValues;
  names: BillingFilterNames;
  showOwnerFilter: boolean;
  myId: string | undefined;
  setParams: SetParams;
}) {
  const fields = useFieldHandlers(setParams, names);
  const currencyOptions = useListCurrencyOptionsQuery();
  return (
    <>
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
      <MultiFilterSelect
        label="Currency"
        allLabel="All currencies"
        options={(currencyOptions.data?.active ?? []).map((code) => ({
          value: code,
          label: code,
        }))}
        selected={values.currencies}
        nameOf={(v) => v}
        onToggle={fields.currency.onToggle}
        onClear={fields.currency.onClear}
      />
    </>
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
  return (
    <FilterPanel
      activeCount={countBillingFilters(values)}
      total={total}
      isUpdating={isUpdating}
      noun={NOUN}
      onClearAll={onClearAll}
    >
      <BillingFilterFields
        values={values}
        names={names}
        showOwnerFilter={showOwnerFilter}
        myId={myId}
        setParams={setParams}
      />
    </FilterPanel>
  );
}
import type { BillingSortValue } from "@/components/billing/BillingCycleTable";
import type { BillingCycleSort as BillingSortKey, ListBillingCyclesParams } from "@/types";

export const BILLING_SORT_KEYS: BillingSortKey[] = [
  "dueDate",
  "amount",
  "outstanding",
  "company",
];
export const BILLING_DEFAULT_SORT: BillingSortValue = "dueDate";
/** The longest search text the list and its export take. */
export const BILLING_MAX_SEARCH = 200;

/** The sort in the URL ("amount" or "-amount"), or the default when it is missing or unknown. */
export function parseBillingSort(value: string | null): BillingSortValue {
  if (!value) return BILLING_DEFAULT_SORT;
  const key = value.startsWith("-") ? value.slice(1) : value;
  return BILLING_SORT_KEYS.some((s) => s === key)
    ? (value as BillingSortValue)
    : BILLING_DEFAULT_SORT;
}

/** The server takes the field and the direction apart. */
export function splitBillingSort(sort: BillingSortValue): {
  sort: BillingSortKey;
  order: "asc" | "desc";
} {
  return sort.startsWith("-")
    ? { sort: sort.slice(1) as BillingSortKey, order: "desc" }
    : { sort: sort as BillingSortKey, order: "asc" };
}

/** Search and filters: what the list and its totals share. */
export function billingSummaryApiParams(filters: BillingFilterValues, search: string) {
  return { search: search || undefined, ...billingFilterApiParams(filters) };
}

/** The one place the list's query is made from its filters: the page and the export both call it. */
export function billingListApiParams(
  filters: BillingFilterValues,
  search: string,
  sort: string | null,
): Omit<ListBillingCyclesParams, "page" | "limit"> {
  return {
    ...billingSummaryApiParams(filters, search),
    ...splitBillingSort(parseBillingSort(sort)),
  };
}
