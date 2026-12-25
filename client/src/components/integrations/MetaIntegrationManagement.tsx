"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MetaConnectionSection } from "@/components/integrations/MetaConnectionSection";
import { MetaEventsSection } from "@/components/integrations/MetaEventsSection";
import { MetaPageList } from "@/components/integrations/MetaPageList";
import { usePermission } from "@/hooks/usePermission";
import { usePollWhileVisible } from "@/hooks/usePollWhileVisible";
import { useAppDispatch } from "@/store";
import {
  metaLeadsApi,
  useGetMetaIntegrationQuery,
} from "@/store/api/metaLeadsApi";

const POLL_MS = 10_000;
const POLL_LIMIT_MS = 10 * 60_000;

/**
 * `/settings/integrations/meta`: the connection, the Pages and forms, and the leads received.
 * Looks again every 10 seconds while leads are waiting or a fetch is running.
 */
export function MetaIntegrationManagement() {
  const dispatch = useAppDispatch();
  const canConfigure = usePermission("INTEGRATIONS", "configure");
  const { data, isLoading, isError, isFetching, refetch } =
    useGetMetaIntegrationQuery();

  const busy =
    data !== undefined &&
    (data.counts.waiting > 0 ||
      data.pages.some((page) =>
        page.forms.some((form) => form.backfill?.status === "RUNNING"),
      ));
  const { timedOut, restart } = usePollWhileVisible({
    active: busy,
    intervalMs: POLL_MS,
    limitMs: POLL_LIMIT_MS,
    onTick: () =>
      void dispatch(
        metaLeadsApi.util.invalidateTags([
          { type: "MetaIntegration", id: "STATE" },
          { type: "MetaIntegration", id: "EVENTS" },
        ]),
      ),
  });

  if (isLoading) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading the Meta integration"
        className="flex flex-col gap-4"
      >
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className="flex flex-col gap-3">
        <Alert variant="destructive">
          <AlertTitle>Meta lead ads could not be loaded</AlertTitle>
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

  const connected = data.status === "CONNECTED";
  const hasConnection = connected || data.status === "NEEDS_RECONNECT";

  return (
    <div className="divide-y">
      <MetaConnectionSection state={data} canConfigure={canConfigure} />

      {timedOut ? (
        <div className="py-6">
          <Alert>
            <AlertDescription className="flex flex-wrap items-center gap-3">
              This page stopped refreshing by itself.
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="max-md:h-11"
                onClick={() => {
                  restart();
                  void refetch();
                }}
              >
                Refresh now
              </Button>
            </AlertDescription>
          </Alert>
        </div>
      ) : null}

      {data.configured && hasConnection ? (
        <section aria-labelledby="meta-pages-title" className="grid gap-3 py-6">
          <div className="grid gap-1">
            <h3 id="meta-pages-title" className="text-sm font-medium">
              Pages and forms
            </h3>
            <p className="text-sm text-muted-foreground">
              Switch on the Pages that run lead ads, then choose what each form
              does.
            </p>
          </div>
          <MetaPageList
            pages={data.pages}
            connected={connected}
            canConfigure={canConfigure}
          />
        </section>
      ) : null}

      {data.configured ? (
        <section aria-labelledby="meta-events-title" className="grid gap-3 py-6">
          <div className="grid gap-1">
            <h3 id="meta-events-title" className="text-sm font-medium">
              Recent leads
            </h3>
            <p className="text-sm text-muted-foreground">
              Every lead received from Facebook and Instagram, and what became
              of it.
            </p>
          </div>
          <MetaEventsSection pages={data.pages} canConfigure={canConfigure} />
        </section>
      ) : null}
    </div>
  );
}
