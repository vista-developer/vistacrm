"use client";

import { ScrollDialogContent } from "@/components/common/ScrollDialogContent";
import { PackageComparison } from "@/components/quotations/PackageComparison";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useCatalogOptionsQuery, useListPackagesQuery } from "@/store/api/catalogApi";
import type { BillingInterval, CatalogOption } from "@/types";

/**
 * "Add package": a wide dialog with the packages side by side. Picking one adds its line and
 * closes the dialog. Stays mounted and is driven by `open`.
 */
export function PackagePickerDialog({
  open,
  interval,
  currency,
  onClose,
  onPick,
}: {
  open: boolean;
  interval: BillingInterval;
  currency: string;
  onClose: () => void;
  onPick: (option: CatalogOption) => void;
}) {
  const options = useCatalogOptionsQuery(undefined, { skip: !open });
  // Taglines come from the catalog list; the cards still work without them.
  const list = useListPackagesQuery(undefined, { skip: !open });
  const taglines: Record<string, string | null> = {};
  for (const item of list.data?.items ?? []) taglines[item.id] = item.tagline;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <ScrollDialogContent className="sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Add a package</DialogTitle>
          <DialogDescription>
            Compare what each package includes, then add one as a line. You can
            change its quantity, price and discount afterwards.
          </DialogDescription>
        </DialogHeader>
        {options.isLoading ? (
          <div
            aria-busy="true"
            aria-label="Loading packages"
            className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
          >
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-64 w-full" />
            ))}
          </div>
        ) : options.data ? (
          <PackageComparison
            packages={options.data.packages}
            taglines={taglines}
            interval={interval}
            currency={currency}
            onAdd={(option) => {
              onPick(option);
              onClose();
            }}
          />
        ) : (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-wrap items-center gap-3">
              Packages could not be loaded.
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={options.isFetching}
                onClick={() => void options.refetch()}
              >
                Retry
              </Button>
            </AlertDescription>
          </Alert>
        )}
      </ScrollDialogContent>
    </Dialog>
  );
}
