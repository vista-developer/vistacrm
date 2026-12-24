import { ContentSurface } from "@/components/layout/ContentSurface";
import { Skeleton } from "@/components/ui/skeleton";

/** The page's shape while it loads: header, four stat cards, the desk, a chart and three side panels. */
export function DashboardSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading the dashboard"
      className="flex flex-col gap-4 md:gap-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-4 w-44" />
        </div>
        <Skeleton className="size-10 rounded-full max-md:size-11" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-28 w-full rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-4 md:gap-6">
          <ContentSurface className="flex flex-col gap-3">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-10 w-64" />
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-11 w-full" />
            ))}
          </ContentSurface>
          <ContentSurface className="flex flex-col gap-3">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-10 w-56" />
            <Skeleton className="h-72 w-full rounded-xl" />
          </ContentSurface>
        </div>
        <div className="flex min-w-0 flex-col gap-4 md:gap-6">
          {["h-40", "h-44", "h-28"].map((height, i) => (
            <ContentSurface key={i} className="flex flex-col gap-3">
              <Skeleton className="h-5 w-32" />
              <Skeleton className={`w-full ${height}`} />
            </ContentSurface>
          ))}
        </div>
      </div>
    </div>
  );
}
