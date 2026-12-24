"use client";

import { DateRangeFilter, readDateRange } from "@/components/common/DateRangeFilter";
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
import { isCurrency } from "@/components/billing/PaymentFilters";
import { useListCurrencyOptionsQuery } from "@/store/api/settingsApi";

type FilterNames = ReturnType<typeof useSelectedFilterNames>;

export type TaxInvoiceFilterValues = {
  issued: { from: string; to: string };
  currencies: string[];
  owners: string[];
  companies: string[];
};

/** Reads the tax invoice filters from a URL query. Invalid and duplicate values are dropped. */
export function readTaxInvoiceFilters(
  params: URLSearchParams,
  showOwnerFilter: boolean,
): TaxInvoiceFilterValues {
  return {
    issued: readDateRange(params.get("issued")),
    currencies: parseListParam(params.get("currency"), isCurrency),
    owners: showOwnerFilter ? parseListParam(params.get("owner"), isUuid) : [],
    companies: parseListParam(params.get("company"), isUuid),
  };
}

export function taxInvoiceApiParams(values: TaxInvoiceFilterValues) {
  return {
    issuedFrom: values.issued.from || undefined,
    issuedTo: values.issued.to || undefined,
    currencies: joinListParam(values.currencies),
    ownerIds: joinListParam(values.owners),
    accountIds: joinListParam(values.companies),
  };
}

export function countTaxInvoiceFilters(values: TaxInvoiceFilterValues): number {
  return (
    (values.issued.from || values.issued.to ? 1 : 0) +
    (values.currencies.length > 0 ? 1 : 0) +
    (values.owners.length > 0 ? 1 : 0) +
    (values.companies.length > 0 ? 1 : 0)
  );
}

/** The filter fields of the tax invoices list: the list's panel and the export dialog both draw these. */
export function TaxInvoiceFilterFields({
  values,
  names,
  showOwnerFilter,
  myId,
  setParams,
}: {
  values: TaxInvoiceFilterValues;
  names: FilterNames;
  showOwnerFilter: boolean;
  myId: string | undefined;
  setParams: SetParams;
}) {
  const currencyOptions = useListCurrencyOptionsQuery();
  const fields = {
    currency: listFieldHandlers(setParams, "currency", { accept: isCurrency }),
    owner: listFieldHandlers(setParams, "owner", {
      accept: isUuid,
      onPick: (id, label) => names.pick("owner", id, label),
    }),
  };
  return (
    <>
      <DateRangeFilter
        title="Issued between"
        verb="Issued"
        param="issued"
        from={values.issued.from}
        to={values.issued.to}
        setParams={setParams}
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
      {showOwnerFilter ? (
        <OwnerFilterSelect
          module="BILLING"
          label="Deal owner"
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
