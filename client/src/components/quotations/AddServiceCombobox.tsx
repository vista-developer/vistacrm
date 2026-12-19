"use client";

import { useState } from "react";
import { MoneyValue } from "@/components/common/MoneyValue";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import { useCatalogOptionsQuery } from "@/store/api/catalogApi";
import type { BillingInterval, CatalogOption } from "@/types";

/**
 * "Add service": a searchable list of the catalog's active services (by name and code), each with
 * its price for the quotation's period and currency in muted text. Picking one calls `onPick`
 * and clears the box. Needs `CATALOG.view`; the caller wraps it in a `PermissionGate`.
 */
export function AddServiceCombobox({
  id,
  interval,
  currency,
  disabled,
  onPick,
}: {
  id: string;
  interval: BillingInterval;
  currency: string;
  disabled?: boolean;
  onPick: (option: CatalogOption) => void;
}) {
  const options = useCatalogOptionsQuery();
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const services = (options.data?.services ?? []).filter(
    (o) =>
      term === "" ||
      o.name.toLowerCase().includes(term) ||
      (o.code ?? "").toLowerCase().includes(term),
  );
  const unavailable = options.data === undefined;
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>Add service</Label>
      <Combobox<CatalogOption>
        items={services}
        value={null}
        inputValue={search}
        filter={null}
        disabled={disabled || unavailable}
        itemToStringLabel={(o) => o.name}
        isItemEqualToValue={(a, b) => a.id === b.id}
        onValueChange={(next) => {
          if (next) onPick(next);
          setSearch("");
        }}
        onInputValueChange={(text, details) => {
          if (details.reason === "input-change") setSearch(text);
          if (details.reason === "input-clear" || details.reason === "clear-press")
            setSearch("");
        }}
      >
        <ComboboxInput
          id={id}
          placeholder={
            unavailable
              ? options.isError
                ? "Not available"
                : "Loading…"
              : "Search by name or code"
          }
          disabled={disabled || unavailable}
        />
        <ComboboxContent>
          <ComboboxEmpty>No services found.</ComboboxEmpty>
          <ComboboxList>
            {(option: CatalogOption) => {
              const price = option.prices.find(
                (p) => p.interval === interval && p.currency === currency,
              );
              return (
                <ComboboxItem key={option.id} value={option}>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">
                      {option.name}
                      {option.code ? (
                        <span className="ms-2 text-xs text-muted-foreground">
                          {option.code}
                        </span>
                      ) : null}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {price ? (
                        <MoneyValue
                          amount={price.amount}
                          currency={price.currency}
                          interval={price.interval}
                          vatMode={price.vatMode}
                        />
                      ) : (
                        "No price for this period"
                      )}
                    </span>
                  </span>
                </ComboboxItem>
              );
            }}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {options.isError && !options.data ? (
        <div role="alert" className="text-xs text-destructive">
          Services could not be loaded.{" "}
          <Button
            type="button"
            variant="link"
            size="xs"
            className="h-auto p-0 text-xs"
            onClick={() => void options.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : null}
    </div>
  );
}
