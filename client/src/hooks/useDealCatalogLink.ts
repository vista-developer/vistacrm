"use client";

import { useCallback, useState } from "react";
import { skipToken } from "@reduxjs/toolkit/query";
import type { DealValueState } from "@/components/deals/DealValueFields";
import { usePermission } from "@/hooks/usePermission";
import { INTERVAL_ORDER } from "@/lib/catalog";
import { currencyName } from "@/lib/money";
import { useCatalogOptionsQuery } from "@/store/api/catalogApi";
import { useListCurrencyOptionsQuery } from "@/store/api/settingsApi";
import type {
  BillingInterval,
  CatalogOption,
  CatalogPrice,
  DealCatalogItem,
  DealCatalogLink,
} from "@/types";

/** The price to fill for `interval`, else the item's own period, else the first one. */
function pickPrice(
  option: CatalogOption,
  interval: BillingInterval,
): CatalogPrice | undefined {
  return (
    option.prices.find((p) => p.interval === interval) ??
    (option.defaultFrequency
      ? option.prices.find((p) => p.interval === option.defaultFrequency)
      : undefined) ??
    INTERVAL_ORDER.map((i) => option.prices.find((p) => p.interval === i)).find(
      Boolean,
    )
  );
}

/** What changed in the catalog link, as the deal API takes it (nothing when unchanged). */
export function catalogLinkRequest(
  initial: DealCatalogItem | null,
  current: DealCatalogItem | null,
): DealCatalogLink {
  if (initial?.id === current?.id && initial?.kind === current?.kind) return {};
  if (!current) {
    return initial?.kind === "PACKAGE" ? { packageId: null } : { serviceId: null };
  }
  return current.kind === "SERVICE"
    ? { serviceId: current.id }
    : { packageId: current.id };
}

/**
 * The "Service or package" link of a deal form and its fill rules (form state only; the server
 * stores what the form sends):
 * 1. Picking fills Value, Currency, Billing period and VAT from the item's price for the current
 *    period, else its own period, else its first price. No prices: nothing is filled.
 * 2. A price in a turned-off currency fills nothing and says so.
 * 3. While the link is set and Value has not been typed over since the last fill, changing the
 *    billing period refills from that period's price (if any).
 * 4. Picking another item refills; clearing the link changes no figure.
 * The title is never touched. `patchValue` is the form's own patch function.
 */
export function useDealCatalogLink({
  initial,
  value,
  patchValue,
}: {
  /** The deal's saved link (a form for a new deal passes null). */
  initial: DealCatalogItem | null;
  value: DealValueState;
  patchValue: (patch: Partial<DealValueState>) => void;
}) {
  const canView = usePermission("CATALOG", "view");
  const options = useCatalogOptionsQuery(canView ? undefined : skipToken);
  const currencies = useListCurrencyOptionsQuery();
  const [item, setItem] = useState<DealCatalogItem | null>(initial);
  // A saved deal's value was set by staff: a period change never overwrites it.
  const [typedOver, setTypedOver] = useState(initial !== null);
  const [note, setNote] = useState<string | null>(null);

  const find = useCallback(
    (link: DealCatalogItem | null): CatalogOption | undefined => {
      if (!link || !options.data) return undefined;
      return (link.kind === "SERVICE" ? options.data.services : options.data.packages).find(
        (o) => o.id === link.id,
      );
    },
    [options.data],
  );

  const pick = useCallback(
    (option: CatalogOption) => {
      setItem({ kind: option.kind, id: option.id, name: option.name, archived: false });
      setNote(null);
      const price = pickPrice(option, value.billingInterval);
      if (!price) return;
      const active = currencies.data?.active;
      if (active && !active.includes(price.currency)) {
        setNote(
          `This price is in ${price.currency} (${currencyName(price.currency)}), which is turned off. Enter the value yourself.`,
        );
        return;
      }
      patchValue({
        amount: price.amount,
        currency: price.currency,
        billingInterval: price.interval,
        vatMode: price.vatMode,
      });
      setTypedOver(false);
    },
    [value.billingInterval, currencies.data, patchValue],
  );

  const clear = useCallback(() => {
    setItem(null);
    setNote(null);
  }, []);

  /** For `DealValueFields.onChange`: notes typing, and refills on a period change. */
  const onValueChange = useCallback(
    (patch: Partial<DealValueState>) => {
      if (patch.amount !== undefined) setTypedOver(true);
      if (
        patch.billingInterval !== undefined &&
        patch.amount === undefined &&
        item &&
        !typedOver
      ) {
        const price = find(item)?.prices.find(
          (p) => p.interval === patch.billingInterval,
        );
        const active = currencies.data?.active;
        if (price && (!active || active.includes(price.currency))) {
          patchValue({
            ...patch,
            amount: price.amount,
            currency: price.currency,
            vatMode: price.vatMode,
          });
          return;
        }
      }
      patchValue(patch);
    },
    [item, typedOver, find, currencies.data, patchValue],
  );

  return {
    item,
    canView,
    options,
    note,
    pick,
    clear,
    onValueChange,
    /** The link as the deal API takes it, only when it changed. */
    request: catalogLinkRequest(initial, item),
  };
}

export type DealCatalogLinkState = ReturnType<typeof useDealCatalogLink>;
