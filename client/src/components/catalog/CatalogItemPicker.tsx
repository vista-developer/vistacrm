"use client";

import Link from "next/link";
import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { MoneyValue } from "@/components/common/MoneyValue";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
} from "@/components/ui/combobox";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { usePermission } from "@/hooks/usePermission";
import type { DealCatalogLinkState } from "@/hooks/useDealCatalogLink";
import { INTERVAL_ORDER } from "@/lib/catalog";
import type { BillingInterval, CatalogOption } from "@/types";

type Group = { value: string; items: CatalogOption[] };

/** The default price of an option for the deal's period, else the first one. */
function shownPrice(option: CatalogOption, interval: BillingInterval) {
  return (
    option.prices.find((p) => p.interval === interval) ??
    INTERVAL_ORDER.map((i) => option.prices.find((p) => p.interval === i)).find(
      Boolean,
    )
  );
}

/**
 * "Service or package" on a deal: pick one item from the catalog, in two groups, searchable by
 * name and code, with its default price in muted text. The chosen item shows as its name (the
 * catalog's name, never typed here) with a Clear button. Needs `CATALOG.view`; without it only
 * the linked name shows, or nothing. Fill rules live in `useDealCatalogLink`.
 */
export function CatalogItemPicker({
  id,
  link,
  billingInterval,
  error,
  disabled,
}: {
  id: string;
  /** A server message about the link (for example the item no longer exists). */
  error?: string;
  link: DealCatalogLinkState;
  billingInterval: BillingInterval;
  disabled?: boolean;
}) {
  const canCreate = usePermission("CATALOG", "create");
  const [search, setSearch] = useState("");
  const { item, options, canView, note } = link;

  if (!canView) {
    if (!item) return null;
    return (
      <div className="grid gap-1.5">
        <span className="text-sm font-medium">Service or package</span>
        <p className="text-sm">
          {item.name}
          {item.archived ? (
            <span className="text-muted-foreground"> (archived)</span>
          ) : null}
        </p>
      </div>
    );
  }

  const term = search.trim().toLowerCase();
  const matches = (o: CatalogOption) =>
    term === "" ||
    o.name.toLowerCase().includes(term) ||
    (o.code ?? "").toLowerCase().includes(term);
  const groups: Group[] = [
    { value: "Services", items: (options.data?.services ?? []).filter(matches) },
    { value: "Packages", items: (options.data?.packages ?? []).filter(matches) },
  ].filter((g) => g.items.length > 0);
  const empty =
    options.data !== undefined &&
    options.data.services.length === 0 &&
    options.data.packages.length === 0;

  return (
    <Field className="gap-1.5">
      <FieldLabel htmlFor={id}>Service or package</FieldLabel>
      {item ? (
        <InputGroup>
          <InputGroupInput
            id={id}
            readOnly
            value={item.archived ? `${item.name} (archived)` : item.name}
            disabled={disabled}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="icon-xs"
              variant="ghost"
              aria-label="Clear service or package"
              disabled={disabled}
              onClick={link.clear}
            >
              <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      ) : (
        <Combobox<CatalogOption>
          items={groups}
          value={null}
          inputValue={search}
          filter={null}
          disabled={disabled || options.data === undefined || empty}
          itemToStringLabel={(o) => o.name}
          isItemEqualToValue={(a, b) => a.kind === b.kind && a.id === b.id}
          onValueChange={(next) => {
            if (next) link.pick(next);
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
              options.data === undefined
                ? options.isError
                  ? "Not available"
                  : "Loading…"
                : "Search services and packages"
            }
            disabled={disabled || options.data === undefined || empty}
          />
          <ComboboxContent>
            <ComboboxEmpty>No results.</ComboboxEmpty>
            <ComboboxList>
              {(group: Group) => (
                <ComboboxGroup key={group.value} items={group.items}>
                  <ComboboxLabel>{group.value}</ComboboxLabel>
                  <ComboboxCollection>
                    {(option: CatalogOption) => {
                      const price = shownPrice(option, billingInterval);
                      return (
                        <ComboboxItem key={`${option.kind}-${option.id}`} value={option}>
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
                                "Price on request"
                              )}
                            </span>
                          </span>
                        </ComboboxItem>
                      );
                    }}
                  </ComboboxCollection>
                </ComboboxGroup>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      )}
      {options.isError && !options.data ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 text-sm text-destructive"
        >
          Services could not be loaded.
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
      {empty && !item ? (
        <p className="text-xs text-muted-foreground">
          No services in the catalog yet
          {canCreate ? (
            <>
              {". "}
              <Link
                href="/settings/services"
                className="underline underline-offset-4 hover:text-foreground"
              >
                Add services in Settings
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
      {error ? (
        <FieldError id={`${id}-error`} role="alert">
          {error}
        </FieldError>
      ) : null}
      {note ? (
        <p role="status" className="text-xs text-muted-foreground">
          {note}
        </p>
      ) : null}
    </Field>
  );
}
