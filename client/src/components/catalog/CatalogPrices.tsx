import { Fragment } from "react";
import { MoneyValue } from "@/components/common/MoneyValue";
import { cn } from "@/lib/utils";
import type { CatalogPrice } from "@/types";

/**
 * The prices of a service or package: each as `AED 1,500/m + VAT`, separated by dots. No prices:
 * "Price on request". Read only; the amounts are the strings the server sent.
 */
export function CatalogPrices({
  prices,
  className,
}: {
  prices: CatalogPrice[];
  className?: string;
}) {
  if (prices.length === 0) {
    return (
      <span className={cn("text-muted-foreground", className)}>
        Price on request
      </span>
    );
  }
  return (
    <span className={cn("inline-flex flex-wrap gap-x-1.5", className)}>
      {prices.map((price, index) => (
        <Fragment key={price.interval}>
          {index > 0 ? (
            <span aria-hidden="true" className="text-muted-foreground">
              ·
            </span>
          ) : null}
          <MoneyValue
            amount={price.amount}
            currency={price.currency}
            interval={price.interval}
            vatMode={price.vatMode}
          />
        </Fragment>
      ))}
    </span>
  );
}
