"use client";

import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Facebook01Icon,
  InstagramIcon,
  Loading03Icon,
} from "@hugeicons/core-free-icons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { IntegrationStatusBadge } from "@/components/integrations/IntegrationStatusBadge";
import { usePermission } from "@/hooks/usePermission";
import { useStartMetaConnect } from "@/hooks/useStartMetaConnect";
import {
  integrationBadgeState,
  META_INTEGRATION_PATH,
} from "@/lib/integrations";
import { useGetMetaIntegrationQuery } from "@/store/api/metaLeadsApi";
import type { MetaIntegrationState } from "@/types";

function MetaIntegrationCard({ state }: { state: MetaIntegrationState }) {
  const canConfigure = usePermission("INTEGRATIONS", "configure");
  const connect = useStartMetaConnect();
  const badge = integrationBadgeState(state);
  const notConnected = state.status === "NOT_CONNECTED" || state.status === "DISCONNECTED";
  const showConnect = state.configured && notConnected && canConfigure;
  const manageLabel = canConfigure ? "Manage" : "View";

  return (
    <article
      aria-labelledby="meta-card-title"
      className="flex flex-col gap-4 rounded-xl bg-muted/40 p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 text-muted-foreground" aria-hidden="true">
          <HugeiconsIcon icon={Facebook01Icon} strokeWidth={2} className="size-6" />
          <HugeiconsIcon icon={InstagramIcon} strokeWidth={2} className="size-6" />
        </div>
        <IntegrationStatusBadge state={badge} />
      </div>
      <div className="grid gap-1">
        <h3 id="meta-card-title" className="text-base font-medium">
          Meta lead ads
        </h3>
        <p className="text-sm text-muted-foreground">
          Add leads from Facebook and Instagram lead forms automatically.
        </p>
      </div>
      {state.status === "NEEDS_RECONNECT" ? (
        <p className="text-sm">Facebook access was lost. Open it to reconnect.</p>
      ) : null}
      {connect.error ? (
        <p role="alert" className="text-sm text-destructive">
          {connect.error}
        </p>
      ) : null}
      <div className="mt-auto flex flex-wrap gap-2">
        {showConnect ? (
          <Button
            type="button"
            className="max-md:h-11"
            disabled={connect.starting}
            onClick={() => void connect.start()}
          >
            {connect.starting ? (
              <HugeiconsIcon
                icon={Loading03Icon}
                strokeWidth={2}
                data-icon="inline-start"
                aria-hidden
                className="motion-safe:animate-spin"
              />
            ) : null}
            Connect
          </Button>
        ) : null}
        {state.configured ? (
          <Button
            variant={showConnect ? "outline" : "default"}
            className="max-md:h-11"
            nativeButton={false}
            render={<Link href={META_INTEGRATION_PATH} />}
          >
            {manageLabel}
          </Button>
        ) : (
          <Button
            variant="outline"
            className="max-md:h-11"
            nativeButton={false}
            render={<Link href={META_INTEGRATION_PATH} />}
          >
            Details
          </Button>
        )}
      </div>
    </article>
  );
}

/** `/settings/integrations`: one card per integration (only Meta today). */
export function IntegrationsOverview() {
  const { data, isLoading, isError, isFetching, refetch } =
    useGetMetaIntegrationQuery();

  if (isLoading) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading integrations"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
      >
        <Skeleton className="h-52 w-full rounded-xl" />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className="flex flex-col gap-3">
        <Alert variant="destructive">
          <AlertTitle>Integrations could not be loaded</AlertTitle>
          <AlertDescription>Something went wrong. Try again.</AlertDescription>
        </Alert>
        <div>
          <Button
            variant="secondary"
            className="max-md:h-11"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            Retry
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <MetaIntegrationCard state={data} />
    </div>
  );
}
