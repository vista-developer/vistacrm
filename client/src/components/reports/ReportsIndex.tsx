"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { Skeleton } from "@/components/ui/skeleton";
import { visibleReportTabs } from "@/lib/reports";
import { useGetMeQuery } from "@/store/api/authApi";

/** `/reports`: opens the first report tab the reader may use; without one, says there is no access. */
export function ReportsIndex() {
  const router = useRouter();
  const { data: me, isLoading } = useGetMeQuery();
  const first = visibleReportTabs(me)[0];

  useEffect(() => {
    if (first) router.replace(first.href);
  }, [first, router]);

  if (isLoading || first) {
    return (
      <div role="status" aria-busy="true" aria-label="Opening reports">
        <Skeleton className="h-10 w-64" />
      </div>
    );
  }
  return <AccessDenied />;
}
