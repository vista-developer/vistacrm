"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import {
  Add01Icon,
  ArrowDown01Icon,
  ArrowUp01Icon,
  Cancel01Icon,
} from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { usePermission } from "@/hooks/usePermission";
import { TEMPLATE_PACKAGES_MAX } from "@/lib/constants";
import { useCatalogOptionsQuery } from "@/store/api/catalogApi";

/**
 * The catalog packages a Packages and plans section shows (up to 4, in order). Choosing needs the
 * catalog view permission; without it the choice is shown as a count and cannot be changed here.
 * Prices come from the catalog when a quotation is made; this only picks which packages.
 */
export function PackageSectionFields({
  packageIds,
  onChange,
  error,
  disabled,
}: {
  packageIds: string[];
  onChange: (next: string[]) => void;
  error?: string;
  disabled?: boolean;
}) {
  const canView = usePermission("CATALOG", "view");
  const options = useCatalogOptionsQuery(undefined, { skip: !canView });

  if (!canView) {
    return (
      <p className="text-sm text-muted-foreground">
        {packageIds.length === 0
          ? "No packages chosen."
          : `${packageIds.length} ${packageIds.length === 1 ? "package" : "packages"} chosen.`}{" "}
        Choosing packages needs access to the service catalog.
      </p>
    );
  }

  const packages = options.data?.packages ?? [];
  const nameOf = (id: string) => packages.find((p) => p.id === id)?.name;
  const available = packages.filter((p) => !packageIds.includes(p.id));
  const full = packageIds.length >= TEMPLATE_PACKAGES_MAX;

  function move(index: number, direction: -1 | 1) {
    const to = index + direction;
    if (to < 0 || to >= packageIds.length) return;
    const next = [...packageIds];
    [next[index], next[to]] = [next[to], next[index]];
    onChange(next);
  }

  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium">Packages shown (up to {TEMPLATE_PACKAGES_MAX})</p>
      {options.isLoading ? (
        <Skeleton className="h-10 w-full max-w-sm" aria-label="Loading packages" />
      ) : options.isError ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-destructive" role="alert">
            The packages could not be loaded.
          </span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={options.isFetching}
            onClick={() => void options.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : (
        <>
          {packageIds.length === 0 ? (
            <p className="text-sm text-muted-foreground">No packages chosen.</p>
          ) : (
            <ol className="grid max-w-md gap-1">
              {packageIds.map((id, index) => {
                const name = nameOf(id);
                return (
                  <li
                    key={id}
                    className="flex items-center gap-1 rounded-md border px-2 py-1"
                  >
                    <span className="min-w-0 flex-1 truncate text-sm">
                      {name ?? "A package that is no longer available"}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={disabled || index === 0}
                      aria-label={`Move ${name ?? "package"} up`}
                      onClick={() => move(index, -1)}
                    >
                      <HugeiconsIcon icon={ArrowUp01Icon} strokeWidth={2} />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={disabled || index === packageIds.length - 1}
                      aria-label={`Move ${name ?? "package"} down`}
                      onClick={() => move(index, 1)}
                    >
                      <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={disabled}
                      aria-label={`Remove ${name ?? "package"}`}
                      onClick={() => onChange(packageIds.filter((p) => p !== id))}
                    >
                      <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
                    </Button>
                  </li>
                );
              })}
            </ol>
          )}
          <div>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={disabled || full || available.length === 0}
                  />
                }
              >
                <HugeiconsIcon
                  icon={Add01Icon}
                  strokeWidth={2}
                  data-icon="inline-start"
                />
                Add package
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64">
                <DropdownMenuGroup>
                  {available.map((pkg) => (
                    <DropdownMenuItem
                      key={pkg.id}
                      onClick={() => onChange([...packageIds, pkg.id])}
                    >
                      {pkg.name}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            {packages.length === 0 ? (
              <p className="mt-2 text-xs text-muted-foreground">
                There are no active packages in the catalog yet.
              </p>
            ) : null}
          </div>
        </>
      )}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
