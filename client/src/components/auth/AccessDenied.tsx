import Link from "next/link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function AccessDenied() {
  return (
    <div className="flex max-w-xl flex-col gap-4">
      <Alert>
        <AlertTitle>You don&apos;t have access to this page</AlertTitle>
        <AlertDescription>
          Ask an administrator to give your role access.
        </AlertDescription>
      </Alert>
      <div>
        <Link
          href="/dashboard"
          className={cn(buttonVariants({ variant: "secondary" }))}
        >
          Back to dashboard
        </Link>
      </div>
    </div>
  );
}
