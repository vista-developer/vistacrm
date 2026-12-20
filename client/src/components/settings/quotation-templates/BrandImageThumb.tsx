"use client";

import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useBrandImageContentQuery } from "@/store/api/brandImagesApi";

/**
 * A library image in a fixed box (`rounded-md border bg-muted/40`, `object-contain`). The picture
 * is fetched with the user's session and held as an object URL by the store, so nothing here
 * revokes it. The caller sizes the box with `className`.
 */
export function BrandImageThumb({
  id,
  alt,
  className,
}: {
  id: string;
  alt: string;
  className?: string;
}) {
  const query = useBrandImageContentQuery(id);
  return (
    <div
      className={cn(
        "relative flex items-center justify-center overflow-hidden rounded-md border bg-muted/40",
        className,
      )}
    >
      {query.isLoading ? (
        <Skeleton className="size-full" aria-label="Loading image" />
      ) : query.data ? (
        <Image
          src={query.data}
          alt={alt}
          fill
          unoptimized
          sizes="(min-width: 640px) 240px, 100vw"
          className="object-contain"
        />
      ) : (
        <div className="flex flex-col items-center gap-1 px-2 text-center">
          <span className="text-xs text-muted-foreground">
            The image could not be shown
          </span>
          <Button
            type="button"
            variant="secondary"
            size="xs"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            Retry
          </Button>
        </div>
      )}
    </div>
  );
}
