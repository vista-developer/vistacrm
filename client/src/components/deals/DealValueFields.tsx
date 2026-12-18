"use client";

import { useEffect } from "react";
import { VatModeField } from "@/components/catalog/VatModeField";
import { VatSplitLine } from "@/components/catalog/VatSplitLine";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useVatPreview } from "@/hooks/useVatPreview";
import { BILLING_INTERVALS, BILLING_INTERVAL_LABEL } from "@/lib/deals";
import { currencyLabel } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useListCurrencyOptionsQuery } from "@/store/api/settingsApi";
import type { BillingInterval, VatMode } from "@/types";

export type DealValueState = {
  /** Decimal text as typed. */
  amount: string;
  /** Empty until the active currencies have loaded and the default was filled in. */
  currency: string;
  billingInterval: BillingInterval;
  /** Whether the value has VAT added on top or already inside it. */
  vatMode: VatMode;
};

export type DealValueErrors = Partial<
  Record<keyof DealValueState, string | undefined>
>;

/**
 * Value, Currency and Billing period on one row (Value alone on its line on phones). Used by the
 * deal sheet and the convert dialog. The currency list is the company's active currencies; the
 * default is filled in once they have loaded, so `value.currency === ""` means "not ready":
 * the caller keeps Save disabled until then. A deal in a turned-off currency (`keepCurrency`)
 * shows it as "EUR (turned off)"; once another one is chosen it can no longer be picked.
 */
export function DealValueFields({
  idPrefix,
  value,
  errors,
  disabled,
  keepCurrency,
  onChange,
  className,
  gridClassName,
}: {
  idPrefix: string;
  value: DealValueState;
  errors: DealValueErrors;
  disabled?: boolean;
  /** The currency the deal already has. */
  keepCurrency?: string;
  onChange: (patch: Partial<DealValueState>) => void;
  /** For the wrapper, so a parent grid can place it. */
  className?: string;
  /** Replaces the three-column row, for a parent with its own columns. */
  gridClassName?: string;
}) {
  const options = useListCurrencyOptionsQuery();
  const { data } = options;
  // The server works out net, VAT and total; nothing is calculated here.
  const preview = useVatPreview({
    mode: "deal",
    currency: value.currency,
    lines: [{ key: "value", amount: value.amount, vatMode: value.vatMode }],
  });
  const split = preview.get("value");

  // A new deal starts in the default currency.
  useEffect(() => {
    if (data && value.currency === "") onChange({ currency: data.default });
  }, [data, value.currency, onChange]);

  const active = data?.active ?? [];
  const codes = [...active];
  const offCurrency =
    data && keepCurrency && !active.includes(keepCurrency)
      ? keepCurrency
      : null;
  // The turned-off currency stays selectable only while it is the chosen one.
  if (offCurrency && value.currency === offCurrency) codes.push(offCurrency);
  const items = codes.map((code) => ({
    value: code,
    label:
      code === offCurrency
        ? `${currencyLabel(code)} (turned off)`
        : currencyLabel(code),
  }));
  const intervals = BILLING_INTERVALS.map((v) => ({
    value: v,
    label: BILLING_INTERVAL_LABEL[v],
  }));

  // Only a repeating price needs the explanation.
  const showHint = value.billingInterval !== "ONE_TIME";
  const amountId = `${idPrefix}-amount`;
  const currencyId = `${idPrefix}-currency`;
  const intervalId = `${idPrefix}-billingInterval`;

  return (
    <div className={cn("grid gap-3", className)}>
      <div
        className={cn(
          "grid gap-4",
          gridClassName ??
            "sm:grid-cols-[minmax(0,1fr)_minmax(0,11rem)_minmax(0,9rem)]",
        )}
      >
        <Field
          className="gap-1.5 max-sm:col-span-2"
          data-invalid={errors.amount ? true : undefined}
        >
          <FieldLabel htmlFor={amountId}>Value</FieldLabel>
          <Input
            id={amountId}
            inputMode="decimal"
            autoComplete="off"
            placeholder="12500"
            value={value.amount}
            disabled={disabled}
            aria-invalid={errors.amount ? true : undefined}
            aria-describedby={
              [showHint && `${amountId}-hint`, errors.amount && `${amountId}-error`]
                .filter(Boolean)
                .join(" ") || undefined
            }
            onChange={(e) => onChange({ amount: e.target.value })}
            className="tabular-nums"
          />
          {errors.amount ? (
            <FieldError id={`${amountId}-error`} role="alert">
              {errors.amount}
            </FieldError>
          ) : null}
        </Field>
        <Field className="gap-1.5" data-invalid={errors.currency ? true : undefined}>
          <FieldLabel htmlFor={currencyId}>Currency</FieldLabel>
          <Select
            value={value.currency === "" ? null : value.currency}
            items={items}
            disabled={disabled || !data}
            onValueChange={(next) => {
              if (typeof next === "string") onChange({ currency: next });
            }}
          >
            <SelectTrigger
              id={currencyId}
              className="w-full"
              aria-invalid={errors.currency ? true : undefined}
              aria-describedby={
                errors.currency ? `${currencyId}-error` : undefined
              }
            >
              {/* Closed: the code only. The list shows code and name. */}
              <SelectValue>
                {(selected: string | null) =>
                  selected
                    ? selected === offCurrency
                      ? `${selected} (turned off)`
                      : selected
                    : data
                      ? "Choose a currency"
                      : options.isError
                        ? "Not available"
                        : "Loading…"
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="w-max max-w-[calc(100vw-2rem)] min-w-(--anchor-width)">
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.currency ? (
            <FieldError id={`${currencyId}-error`} role="alert">
              {errors.currency}
            </FieldError>
          ) : null}
        </Field>
        <Field
          className="gap-1.5"
          data-invalid={errors.billingInterval ? true : undefined}
        >
          <FieldLabel htmlFor={intervalId}>Billing period</FieldLabel>
          <Select
            value={value.billingInterval}
            items={intervals}
            disabled={disabled}
            onValueChange={(next) => {
              if (typeof next === "string")
                onChange({ billingInterval: next as BillingInterval });
            }}
          >
            <SelectTrigger
              id={intervalId}
              className="w-full"
              aria-invalid={errors.billingInterval ? true : undefined}
              aria-describedby={
                errors.billingInterval ? `${intervalId}-error` : undefined
              }
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {intervals.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.billingInterval ? (
            <FieldError id={`${intervalId}-error`} role="alert">
              {errors.billingInterval}
            </FieldError>
          ) : null}
        </Field>
      </div>
      <div className="grid gap-1.5">
        <VatModeField
          label="the value"
          value={value.vatMode}
          disabled={disabled}
          onChange={(vatMode) => onChange({ vatMode })}
        />
        <VatSplitLine
          split={split.split}
          rate={preview.rate}
          currency={value.currency}
          pending={split.pending}
          failed={split.failed}
        />
      </div>
      {showHint ? (
        <p id={`${amountId}-hint`} className="text-xs text-muted-foreground">
          Price for one period, for example one month.
        </p>
      ) : null}
      {options.isError && !data ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 text-sm text-destructive"
        >
          Currencies could not be loaded.
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => void options.refetch()}
            disabled={options.isFetching}
          >
            Retry
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** True while the currency list has not loaded: Save stays disabled. */
export function currencyNotReady(value: DealValueState): boolean {
  return value.currency === "";
}
