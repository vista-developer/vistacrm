import { cn } from "@/lib/utils";
import type { DealCatalogItem } from "@/types";

/**
 * The linked service or package, muted and small, under a deal's title. It is the catalog
 * item's current name, so it can't be edited here. Nothing when the deal has none.
 */
export function DealCatalogName({
  item,
  className,
}: {
  item: DealCatalogItem | null;
  className?: string;
}) {
  if (!item) return null;
  return (
    <span
      title={item.name}
      className={cn("block truncate text-xs text-muted-foreground", className)}
    >
      {item.name}
      {item.archived ? " (archived)" : ""}
    </span>
  );
}
