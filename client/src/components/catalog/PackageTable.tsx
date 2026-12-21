"use client";

import { Fragment } from "react";
import { CatalogPrices } from "@/components/catalog/CatalogPrices";
import {
  CatalogTable,
  type CatalogColumn,
} from "@/components/catalog/CatalogTable";
import { MoneyValue } from "@/components/common/MoneyValue";
import type { ServicePackageItem } from "@/types";

export const PACKAGE_ID_PREFIX = "package";

/** "AED 2,300/m · AED 6,600/q", the server's sums of the net prices. */
export function SeparatePrices({
  package: item,
  prefix,
  suffix,
  className,
}: {
  package: ServicePackageItem;
  prefix?: string;
  suffix?: string;
  className?: string;
}) {
  // Only periods the package itself has a price for.
  const shown = item.separatePrices.filter((s) =>
    item.prices.some((p) => p.interval === s.interval),
  );
  if (shown.length === 0) return null;
  return (
    <span className={className}>
      {prefix}
      {shown.map((s, index) => (
        <Fragment key={s.interval}>
          {index > 0 ? " · " : null}
          <MoneyValue amount={s.net} currency={s.currency} interval={s.interval} />
        </Fragment>
      ))}
      {suffix}
    </span>
  );
}

function includesText(item: ServicePackageItem): string {
  const included = item.services.filter((s) => s.included).length;
  const excluded = item.services.length - included;
  const base = `${included} ${included === 1 ? "service" : "services"}`;
  return excluded > 0 ? `${base} · ${excluded} not included` : base;
}

const COLUMNS: CatalogColumn<ServicePackageItem>[] = [
  {
    key: "package",
    header: "Package",
    cell: (item) => (
      <div className="min-w-0">
        <span title={item.name} className="block max-w-72 truncate font-medium">
          {item.name}
        </span>
        {item.tagline ? (
          <span className="block max-w-72 truncate text-xs text-muted-foreground">
            {item.tagline}
          </span>
        ) : null}
        {/* On a phone the price wraps under the name. */}
        <div className="mt-0.5 text-xs md:hidden">
          <CatalogPrices prices={item.prices} />
        </div>
      </div>
    ),
  },
  {
    key: "includes",
    header: "Includes",
    className: "text-muted-foreground max-md:hidden",
    cell: includesText,
  },
  {
    key: "price",
    header: "Price",
    className: "max-md:hidden",
    cell: (item) => (
      <div className="grid gap-0.5">
        <CatalogPrices prices={item.prices} />
        <SeparatePrices
          package={item}
          prefix="Separately "
          suffix=" excl. VAT"
          className="text-xs text-muted-foreground"
        />
      </div>
    ),
  },
  {
    key: "usage",
    header: "In use",
    className: "text-muted-foreground max-md:hidden",
    cell: (item) => {
      const { deals, quotations, proformas } = item.usage;
      return [
        deals > 0 ? `${deals} ${deals === 1 ? "deal" : "deals"}` : "",
        quotations > 0
          ? `${quotations} ${quotations === 1 ? "quotation" : "quotations"}`
          : "",
        proformas > 0
          ? `${proformas} ${proformas === 1 ? "proforma" : "proformas"}`
          : "",
      ]
        .filter(Boolean)
        .join(" · ");
    },
  },
];

/** The packages list: see `CatalogTable`. */
export function PackageTable(
  props: Omit<
    React.ComponentProps<typeof CatalogTable<ServicePackageItem>>,
    "idPrefix" | "label" | "noun" | "columns"
  >,
) {
  return (
    <CatalogTable<ServicePackageItem>
      idPrefix={PACKAGE_ID_PREFIX}
      label={props.archived ? "Archived packages" : "Packages"}
      noun="package"
      columns={COLUMNS}
      {...props}
    />
  );
}
