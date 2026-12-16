"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useGetMeQuery } from "@/store/api/authApi";
import { useAppSelector } from "@/store";
import { isApiError } from "@/lib/api-error";

/** UX gate only. The API is the security boundary. */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { isLoading, isSuccess, error, refetch, isFetching } = useGetMeQuery(
    undefined,
    {
      // Permissions can change while the tab is in the background (plan 03, Q4).
      refetchOnFocus: true,
    },
  );

  const userSignedOut = useAppSelector((s) => s.auth.userSignedOut);
  const unauthorized = isApiError(error) && error.status === 401;

  useEffect(() => {
    if (unauthorized) {
      // After a deliberate sign-out, drop next= so it matches useSignOut's own replace.
      router.replace(
        userSignedOut
          ? "/login"
          : `/login?next=${encodeURIComponent(pathname)}`,
      );
    }
  }, [unauthorized, userSignedOut, pathname, router]);

  if (isLoading) {
    return (
      <main id="main" className="w-full px-4 py-6 sm:px-6 lg:px-8">
        <div
          aria-busy="true"
          aria-label="Loading your session"
          className="flex min-h-[60svh] w-full flex-col items-center justify-center gap-4"
        >
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-32 w-full max-w-xl" />
        </div>
      </main>
    );
  }

  if (unauthorized) return null;

  if (error || !isSuccess) {
    return (
      <main id="main" className="w-full px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto flex min-h-[60svh] w-full max-w-md flex-col justify-center gap-4">
          <Alert variant="destructive">
            <AlertTitle>We couldn&apos;t load your session</AlertTitle>
            <AlertDescription>
              {isApiError(error)
                ? error.message
                : "Something went wrong. Try again."}
            </AlertDescription>
          </Alert>
          <Button onClick={() => refetch()} disabled={isFetching}>
            Retry
          </Button>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
