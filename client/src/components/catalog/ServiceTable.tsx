"use client";

import { CatalogPrices } from "@/components/catalog/CatalogPrices";
import {
  CatalogTable,
  type CatalogColumn,
} from "@/components/catalog/CatalogTable";
import { FREQUENCY_LABEL } from "@/lib/catalog";
import { catalogDueText } from "@/lib/service-work";
import type { ServiceItem } from "@/types";

export const SERVICE_ID_PREFIX = "service";

function usageText(service: ServiceItem): string {
  const parts: string[] = [];
  const { packages, deals, quotations, proformas } = service.usage;
  if (packages > 0) parts.push(`${packages} ${packages === 1 ? "package" : "packages"}`);
  if (deals > 0) parts.push(`${deals} ${deals === 1 ? "deal" : "deals"}`);
  if (quotations > 0)
    parts.push(`${quotations} ${quotations === 1 ? "quotation" : "quotations"}`);
  if (proformas > 0)
    parts.push(`${proformas} ${proformas === 1 ? "proforma" : "proformas"}`);
  return parts.join(" · ");
}

const COLUMNS: CatalogColumn<ServiceItem>[] = [
  {
    key: "service",
    header: "Service",
    cell: (service) => (
      <div className="min-w-0">
        <div className="flex items-baseline gap-2">
          <span
            title={service.name}
            className="block max-w-72 truncate font-medium"
          >
            {service.name}
          </span>
          {service.code ? (
            <span className="shrink-0 text-xs text-muted-foreground">
              {service.code}
            </span>
          ) : null}
        </div>
        <div className="mt-0.5 text-xs text-muted-foreground">
          {catalogDueText(service.dueMonthsAfter ?? 0, service.dueDaysAfter ?? 0)}
        </div>
        {/* On a phone the prices wrap under the name. */}
        <div className="mt-0.5 text-xs md:hidden">
          <CatalogPrices prices={service.prices} />
        </div>
      </div>
    ),
  },
  {
    key: "frequency",
    header: "Work done",
    className: "text-muted-foreground max-md:hidden",
    cell: (service) => FREQUENCY_LABEL[service.defaultFrequency],
  },
  {
    key: "prices",
    header: "Prices",
    className: "max-md:hidden",
    cell: (service) => <CatalogPrices prices={service.prices} />,
  },
  {
    key: "usage",
    header: "In use",
    className: "text-muted-foreground max-md:hidden",
    cell: usageText,
  },
];

/** The services list: see `CatalogTable`. */
export function ServiceTable(
  props: Omit<
    React.ComponentProps<typeof CatalogTable<ServiceItem>>,
    "idPrefix" | "label" | "noun" | "columns"
  >,
) {
  return (
    <CatalogTable<ServiceItem>
      idPrefix={SERVICE_ID_PREFIX}
      label={props.archived ? "Archived services" : "Services"}
      noun="service"
      columns={COLUMNS}
      {...props}
    />
  );
}
