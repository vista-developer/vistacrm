"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { Loading03Icon } from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useStartMetaConnect } from "@/hooks/useStartMetaConnect";
import { isApiError } from "@/lib/api-error";
import { META_INTEGRATION_PATH } from "@/lib/integrations";
import { useFinishMetaConnectMutation } from "@/store/api/metaLeadsApi";

type Outcome =
  | { kind: "connecting" }
  | { kind: "cancelled" }
  | { kind: "error"; message: string };

/**
 * Where Facebook sends the person back. Reads `code` and `state` once, takes them out of the
 * address at once, finishes the connection and goes to the Meta page. A cancelled or failed
 * sign-in says so and offers to start again.
 */
export function MetaConnectCallback() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [finish] = useFinishMetaConnectMutation();
  const connect = useStartMetaConnect();
  const started = useRef(false);

  // Read once: the address is cleaned below, and a second render must not lose the values.
  const [initial] = useState(() => ({
    code: searchParams.get("code"),
    state: searchParams.get("state"),
    error: searchParams.get("error"),
  }));

  const [outcome, setOutcome] = useState<Outcome>(() =>
    initial.error === "access_denied"
      ? { kind: "cancelled" }
      : initial.error
        ? {
            kind: "error",
            message: "Facebook did not accept the sign-in. Start again.",
          }
        : initial.code && initial.state
          ? { kind: "connecting" }
          : {
              kind: "error",
              message: "This sign-in link is not valid. Start again.",
            },
  );

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // The code is single-use and sensitive: out of the address bar and the history first.
    router.replace(pathname);
    if (!initial.code || !initial.state || initial.error) return;
    finish({ code: initial.code, state: initial.state })
      .unwrap()
      .then(() => {
        toast.success("Facebook connected");
        router.replace(META_INTEGRATION_PATH);
      })
      .catch((err: unknown) => {
        setOutcome({
          kind: "error",
          message: isApiError(err)
            ? err.message
            : "Something went wrong. Start again.",
        });
      });
  }, [finish, initial, pathname, router]);

  if (outcome.kind === "connecting") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-64 flex-col items-center justify-center gap-3 text-sm text-muted-foreground"
      >
        <HugeiconsIcon
          icon={Loading03Icon}
          strokeWidth={2}
          aria-hidden
          className="size-6 motion-safe:animate-spin"
        />
        Connecting to Facebook…
      </div>
    );
  }

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <Alert variant={outcome.kind === "error" ? "destructive" : "default"}>
        <AlertTitle>
          {outcome.kind === "cancelled"
            ? "You cancelled the Facebook sign-in."
            : "Facebook was not connected"}
        </AlertTitle>
        {outcome.kind === "error" ? (
          <AlertDescription>{outcome.message}</AlertDescription>
        ) : null}
      </Alert>
      {connect.error ? (
        <p role="alert" className="text-sm text-destructive">
          {connect.error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {outcome.kind === "error" ? (
          <Button
            type="button"
            className="max-md:h-11"
            disabled={connect.starting}
            onClick={() => void connect.start()}
          >
            Try again
          </Button>
        ) : null}
        <Button
          variant="outline"
          className="max-md:h-11"
          nativeButton={false}
          render={<Link href="/settings/integrations" />}
        >
          Back to integrations
        </Button>
      </div>
    </div>
  );
}
