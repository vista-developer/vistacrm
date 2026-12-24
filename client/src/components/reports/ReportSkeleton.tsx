import { ContentSurface } from "@/components/layout/ContentSurface";
import { Skeleton } from "@/components/ui/skeleton";

/** The tab's shape while it loads: four stat cards, two half panels and a wide one. */
export function ReportSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="flex flex-col gap-4 md:gap-6"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-20 w-full rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-4 md:gap-6 xl:grid-cols-2">
        {Array.from({ length: 2 }, (_, i) => (
          <ContentSurface key={i} className="flex flex-col gap-3">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-64 w-full rounded-xl" />
          </ContentSurface>
        ))}
      </div>
      <ContentSurface className="flex flex-col gap-3">
        <Skeleton className="h-5 w-32" />
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </ContentSurface>
    </div>
  );
}
