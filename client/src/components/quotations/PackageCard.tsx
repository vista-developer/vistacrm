import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { MoneyValue } from "@/components/common/MoneyValue";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { BillingInterval, CatalogOption } from "@/types";

/**
 * One package on the comparison: its name, tagline, price for the quotation's period and
 * currency, and what it includes (a check) or does not (a cross), each with its note. The list
 * always says which in words for screen readers, so the icons are never the only signal.
 */
export function PackageCard({
  option,
  tagline,
  interval,
  currency,
  disabled,
  onAdd,
}: {
  option: CatalogOption;
  tagline: string | null;
  interval: BillingInterval;
  currency: string;
  disabled?: boolean;
  onAdd: (option: CatalogOption) => void;
}) {
  const price = option.prices.find(
    (p) => p.interval === interval && p.currency === currency,
  );
  const lines = option.lines ?? [];
  return (
    <Card size="sm" className="h-full">
      <CardHeader>
        <CardTitle className="text-base">{option.name}</CardTitle>
        {tagline ? (
          <CardDescription>{tagline}</CardDescription>
        ) : null}
        <p className="pt-1 text-sm font-medium">
          {price ? (
            <MoneyValue
              amount={price.amount}
              currency={price.currency}
              interval={price.interval}
              vatMode={price.vatMode}
            />
          ) : (
            <span className="text-muted-foreground">Price on request</span>
          )}
        </p>
      </CardHeader>
      <CardContent className="flex-1">
        {lines.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No services in this package.
          </p>
        ) : (
          <ul
            aria-label={`What ${option.name} includes`}
            className="grid gap-1.5 text-sm"
          >
            {lines.map((line, i) => (
              <li
                key={i}
                className={
                  line.included
                    ? "flex items-start gap-2"
                    : "flex items-start gap-2 text-muted-foreground"
                }
              >
                <HugeiconsIcon
                  icon={line.included ? Tick02Icon : Cancel01Icon}
                  strokeWidth={2}
                  aria-hidden
                  className="mt-0.5 size-4 shrink-0"
                />
                <span className="min-w-0">
                  <span className="sr-only">
                    {line.included ? "Included: " : "Not included: "}
                  </span>
                  {line.name}
                  {line.note ? (
                    <span className="block text-xs text-muted-foreground">
                      {line.note}
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <CardFooter>
        <Button
          type="button"
          variant="outline"
          className="w-full"
          disabled={disabled}
          onClick={() => onAdd(option)}
        >
          Add to quotation
        </Button>
      </CardFooter>
    </Card>
  );
}
