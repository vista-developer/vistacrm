"use client";

import { useId } from "react";
import { format } from "date-fns";
import { DatePicker, parseDay } from "@/components/common/DatePicker";
import { MultiFilterSelect } from "@/components/common/MultiFilterSelect";
import { OwnerFilterSelect } from "@/components/common/OwnerFilterSelect";
import { Label } from "@/components/ui/label";
import type { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import {
  isUuid,
  joinListParam,
  listFieldHandlers,
  parseListParam,
  type SetParams,
} from "@/lib/list-params";
import { useGetPaymentsSummaryQuery } from "@/store/api/billingApi";

type FilterNames = ReturnType<typeof useSelectedFilterNames>;

export type PaymentFilterValues = {
  paid: { from: string; to: string };
  currencies: string[];
  owners: string[];
  companies: string[];
};

export const isCurrency = (value: string) => /^[A-Z]{3}$/.test(value);

const PAID_PATTERN = /^(\d{4}-\d{2}-\d{2})?\.\.(\d{4}-\d{2}-\d{2})?$/;

/** `?paid=FROM..TO` (either end may be empty). Bad dates, or an end before the start, are dropped. */
export function readPaid(raw: string | null): { from: string; to: string } {
  const match = PAID_PATTERN.exec(raw ?? "");
  const from = match?.[1] && parseDay(match[1]) ? match[1] : "";
  const to = match?.[2] && parseDay(match[2]) ? match[2] : "";
  if (from && to && to < from) return { from: "", to: "" };
  return { from, to };
}

const writePaid = (from: string, to: string): string | null =>
  from || to ? `${from}..${to}` : null;

export function paidText(from: string, to: string): string {
  const start = parseDay(from);
  const end = parseDay(to);
  if (start && end) {
    return start.getFullYear() === end.getFullYear()
      ? `${format(start, "d MMM")} – ${format(end, "d MMM yyyy")}`
      : `${format(start, "d MMM yyyy")} – ${format(end, "d MMM yyyy")}`;
  }
  if (start) return `from ${format(start, "d MMM yyyy")}`;
  if (end) return `until ${format(end, "d MMM yyyy")}`;
  return "";
}

/** Reads the payment filters from a URL query. Invalid and duplicate values are dropped. */
export function readPaymentFilters(
  params: URLSearchParams,
  showOwnerFilter: boolean,
): PaymentFilterValues {
  return {
    paid: readPaid(params.get("paid")),
    currencies: parseListParam(params.get("currency"), isCurrency),
    owners: showOwnerFilter ? parseListParam(params.get("owner"), isUuid) : [],
    companies: parseListParam(params.get("company"), isUuid),
  };
}

/** The filters the list and its totals share (the currencies are separate, so the picker lists them all). */
export function paymentBaseApiParams(values: PaymentFilterValues) {
  return {
    paidFrom: values.paid.from || undefined,
    paidTo: values.paid.to || undefined,
    ownerIds: joinListParam(values.owners),
    accountIds: joinListParam(values.companies),
  };
}

export function countPaymentFilters(values: PaymentFilterValues): number {
  return (
    (values.paid.from || values.paid.to ? 1 : 0) +
    (values.currencies.length > 0 ? 1 : 0) +
    (values.owners.length > 0 ? 1 : 0) +
    (values.companies.length > 0 ? 1 : 0)
  );
}

/** Two date fields in one filter cell: payments received from one day to another, both included. */
function PaidBetween({
  from,
  to,
  setParams,
}: {
  from: string;
  to: string;
  setParams: SetParams;
}) {
  const id = useId();
  return (
    <div
      role="group"
      aria-labelledby={`${id}-title`}
      className="flex min-w-0 flex-col gap-1.5 sm:col-span-2"
    >
      <span id={`${id}-title`} className="text-xs text-muted-foreground">
        Paid between
      </span>
      <div className="grid grid-cols-2 gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor={`${id}-from`} className="sr-only">
            Paid from
          </Label>
          <DatePicker
            id={`${id}-from`}
            label="Paid from"
            placeholder="From"
            value={from}
            max={to || undefined}
            onChange={(next) => setParams({ paid: writePaid(next, to), page: null })}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor={`${id}-to`} className="sr-only">
            Paid until
          </Label>
          <DatePicker
            id={`${id}-to`}
            label="Paid until"
            placeholder="Until"
            value={to}
            min={from || undefined}
            onChange={(next) => setParams({ paid: writePaid(from, next), page: null })}
          />
        </div>
      </div>
    </div>
  );
}

/** The filter fields of the payments list: the list's panel and the export dialog both draw these. */
export function PaymentFilterFields({
  values,
  names,
  showOwnerFilter,
  myId,
  setParams,
}: {
  values: PaymentFilterValues;
  names: FilterNames;
  showOwnerFilter: boolean;
  myId: string | undefined;
  setParams: SetParams;
}) {
  // Without the currency filter, so the picker still lists every currency in the range.
  const everyCurrency = useGetPaymentsSummaryQuery(paymentBaseApiParams(values));
  const currencyOptions = (everyCurrency.data?.byCurrency ?? []).map((c) => ({
    value: c.currency,
    label: c.currency,
  }));
  const fields = {
    currency: listFieldHandlers(setParams, "currency", { accept: isCurrency }),
    owner: listFieldHandlers(setParams, "owner", {
      accept: isUuid,
      onPick: (id, label) => names.pick("owner", id, label),
    }),
  };
  return (
    <>
      <PaidBetween
        from={values.paid.from}
        to={values.paid.to}
        setParams={setParams}
      />
      <MultiFilterSelect
        label="Currency"
        allLabel="All currencies"
        options={currencyOptions}
        selected={values.currencies}
        nameOf={(v) => v}
        onToggle={fields.currency.onToggle}
        onClear={fields.currency.onClear}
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
    </>
  );
}
/** The one place the list's query is made from its filters: the page, its totals and the export call it. */
export function paymentListApiParams(values: PaymentFilterValues) {
  return {
    ...paymentBaseApiParams(values),
    currencies: joinListParam(values.currencies),
  };
}
