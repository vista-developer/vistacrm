import Link from "next/link";
import { PackageCard } from "@/components/quotations/PackageCard";
import { usePermission } from "@/hooks/usePermission";
import type { BillingInterval, CatalogOption } from "@/types";

/**
 * The packages side by side (a row of `PackageCard`s, one per active package, in catalog order),
 * so a salesperson can compare Starter, Essential and Premium before adding one. Empty: "No
 * packages yet", with a link to Settings > Packages only for people who may add packages.
 */
export function PackageComparison({
  packages,
  taglines,
  interval,
  currency,
  disabled,
  onAdd,
}: {
  packages: CatalogOption[];
  /** Package id to tagline. */
  taglines: Record<string, string | null>;
  interval: BillingInterval;
  currency: string;
  disabled?: boolean;
  onAdd: (option: CatalogOption) => void;
}) {
  const canCreate = usePermission("CATALOG", "create");
  if (packages.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No packages yet
        {canCreate ? (
          <>
            {". "}
            <Link
              href="/settings/packages"
              className="underline underline-offset-4 hover:text-foreground"
            >
              Add packages in Settings
            </Link>
          </>
        ) : null}
      </p>
    );
  }
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {packages.map((option) => (
        <PackageCard
          key={option.id}
          option={option}
          tagline={taglines[option.id] ?? null}
          interval={interval}
          currency={currency}
          disabled={disabled}
          onAdd={onAdd}
        />
      ))}
    </div>
  );
}
