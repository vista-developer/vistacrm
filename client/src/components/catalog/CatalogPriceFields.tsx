"use client";

import { useEffect } from "react";
import { VatModeField } from "@/components/catalog/VatModeField";
import { VatSplitLine } from "@/components/catalog/VatSplitLine";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useVatPreview } from "@/hooks/useVatPreview";
import { INTERVAL_ORDER, PRICE_LABEL, type PriceRows } from "@/lib/catalog";
import { currencyLabel } from "@/lib/money";
import { useListCatalogCurrenciesQuery } from "@/store/api/catalogApi";
import type { BillingInterval, CatalogPrice, VatMode } from "@/types";

/**
 * The currency and one price per billing period, each with its VAT option and the server's
 * net / VAT / total line under it. Used by the service dialog and the package sheet. The
 * currency is empty ("not ready") until the active currencies have loaded and the default was
 * filled in, so the caller keeps Save disabled while `currency === ""`. A saved currency that
 * was turned off stays selectable as "EUR (turned off)" until another one is chosen.
 */
export function CatalogPriceFields({
  idPrefix,
  currency,
  rows,
  saved,
  keepCurrency,
  errors,
  disabled,
  onCurrencyChange,
  onRowChange,
}: {
  idPrefix: string;
  currency: string;
  rows: PriceRows;
  /** The prices as saved, so an unchanged one shows its own split without a request. */
  saved?: CatalogPrice[];
  /** The item's stored currency. */
  keepCurrency?: string;
  errors: { currency?: string; prices?: string };
  disabled?: boolean;
  onCurrencyChange: (next: string) => void;
  onRowChange: (
    interval: BillingInterval,
    patch: Partial<{ amount: string; vatMode: VatMode }>,
  ) => void;
}) {
  const options = useListCatalogCurrenciesQuery();
  const { data } = options;

  // A new item starts in the default currency.
  useEffect(() => {
    if (data && currency === "") onCurrencyChange(data.default);
  }, [data, currency, onCurrencyChange]);

  const active = data?.active ?? [];
  const offCurrency =
    data && keepCurrency && !active.includes(keepCurrency) ? keepCurrency : null;
  const codes = [...active];
  if (offCurrency && currency === offCurrency) codes.push(offCurrency);
  const items = codes.map((code) => ({
    value: code,
    label:
      code === offCurrency
        ? `${currencyLabel(code)} (turned off)`
        : currencyLabel(code),
  }));
  // One active currency and nothing else to choose: no field.
  const showCurrency = codes.length > 1;

  const preview = useVatPreview({
    mode: "catalog",
    currency,
    lines: INTERVAL_ORDER.map((interval) => {
      const price = saved?.find((p) => p.interval === interval);
      return {
        key: interval,
        amount: rows[interval].amount,
        vatMode: rows[interval].vatMode,
        saved: price
          ? {
              currency: price.currency,
              amount: price.amount,
              vatMode: price.vatMode,
              split: price.split,
            }
          : undefined,
      };
    }),
  });

  const currencyId = `${idPrefix}-currency`;
  const pricesErrorId = `${idPrefix}-prices-error`;

  return (
    <div className="grid gap-4">
      {showCurrency ? (
        <Field
          className="gap-1.5 sm:max-w-64"
          data-invalid={errors.currency ? true : undefined}
        >
          <FieldLabel htmlFor={currencyId}>Currency</FieldLabel>
          <Select
            value={currency === "" ? null : currency}
            items={items}
            disabled={disabled || !data}
            onValueChange={(next) => {
              if (typeof next === "string") onCurrencyChange(next);
            }}
          >
            <SelectTrigger
              id={currencyId}
              className="w-full"
              aria-invalid={errors.currency ? true : undefined}
              aria-describedby={errors.currency ? `${currencyId}-error` : undefined}
            >
              <SelectValue>
                {(selected: string | null) =>
                  selected
                    ? selected === offCurrency
                      ? `${selected} (turned off)`
                      : selected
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
      ) : null}

      <div className="grid gap-3">
        {INTERVAL_ORDER.map((interval) => {
          const row = rows[interval];
          const label = PRICE_LABEL[interval];
          const amountId = `${idPrefix}-price-${interval}`;
          const state = preview.get(interval);
          return (
            <div key={interval} className="grid gap-1.5">
              <FieldLabel htmlFor={amountId}>{label}</FieldLabel>
              <div className="grid gap-2 sm:grid-cols-[minmax(0,14rem)_auto] sm:items-center">
                <InputGroup className="h-10">
                  <InputGroupAddon>
                    <InputGroupText>{currency}</InputGroupText>
                  </InputGroupAddon>
                  <InputGroupInput
                    id={amountId}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="Not offered"
                    value={row.amount}
                    disabled={disabled}
                    aria-describedby={errors.prices ? pricesErrorId : undefined}
                    className="tabular-nums"
                    onChange={(e) =>
                      onRowChange(interval, { amount: e.target.value })
                    }
                  />
                </InputGroup>
                {row.amount.trim() !== "" ? (
                  <VatModeField
                    compact
                    label={label}
                    value={row.vatMode}
                    disabled={disabled}
                    onChange={(vatMode) => onRowChange(interval, { vatMode })}
                  />
                ) : null}
              </div>
              <VatSplitLine
                split={state.split}
                rate={preview.rate}
                currency={currency}
                pending={state.pending}
                failed={state.failed}
              />
            </div>
          );
        })}
      </div>
      {errors.prices ? (
        <FieldError id={pricesErrorId} role="alert">
          {errors.prices}
        </FieldError>
      ) : (
        <p className="text-xs text-muted-foreground">
          Leave empty if you don&apos;t sell it this way.
        </p>
      )}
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
