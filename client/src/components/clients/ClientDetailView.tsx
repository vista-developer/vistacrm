"use client";

import { Activity, useState } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { Building03Icon } from "@hugeicons/core-free-icons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BackButton } from "@/components/common/BackButton";
import { ClientBillingTab } from "@/components/clients/ClientBillingTab";
import { ClientEngagementsTab } from "@/components/clients/ClientEngagementsTab";
import { ClientOverview } from "@/components/clients/ClientOverview";
import { ClientServicesTab } from "@/components/clients/ClientServicesTab";
import { ClientStatusBadge } from "@/components/clients/ClientStatusBadge";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { usePermission } from "@/hooks/usePermission";
import { useRecordFiles } from "@/hooks/useRecordFiles";
import { isApiError } from "@/lib/api-error";
import { useListReturnUrl } from "@/lib/list-return";
import { useGetClientQuery } from "@/store/api/clientsApi";

type Tab = "overview" | "billing" | "services" | "engagement";

function isTab(value: unknown): value is Tab {
  return (
    value === "overview" ||
    value === "billing" ||
    value === "services" ||
    value === "engagement"
  );
}

/**
 * The client page: header, then Overview, Billing, Services and Engagement tabs. Billing and
 * Engagement need billing access; Services needs Client services view (so people who only do the
 * work see Overview and Services).
 */
export function ClientDetailView({ id }: { id: string }) {
  const back = useListReturnUrl("/clients");
  const [tab, setTab] = useState<Tab>("overview");
  const canEdit = usePermission("ACCOUNTS", "edit");
  const canViewServices = usePermission("CLIENT_SERVICES", "view");
  const {
    data: client,
    error,
    isLoading,
    isFetching,
    refetch,
  } = useGetClientQuery(id);
  const missing =
    isApiError(error) && (error.status === 404 || error.status === 400);
  // Owned here, not in the hidden Overview, so queued uploads survive a tab switch.
  const files = useRecordFiles({ entity: "ACCOUNTS", id, canUpload: canEdit });

  if (isLoading) {
    return (
      <div className="flex flex-col gap-3">
        <BackButton href={back} label="Clients" />
        <div
          aria-busy="true"
          aria-label="Loading client"
          className="flex flex-col gap-6"
        >
          <Skeleton className="h-28 w-full rounded-2xl" />
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
            <Skeleton className="h-72 w-full rounded-2xl" />
            <Skeleton className="h-72 w-full rounded-2xl" />
          </div>
        </div>
      </div>
    );
  }

  if (!client || missing) {
    return (
      <div className="flex flex-col gap-3">
        <BackButton href={back} label="Clients" />
        <ContentSurface className="flex flex-col items-start gap-4">
          {missing ? (
            <>
              <Alert variant="destructive">
                <AlertTitle>Client not found</AlertTitle>
                <AlertDescription>
                  It may have been removed, or you may not have access to it.
                </AlertDescription>
              </Alert>
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link href="/clients" />}
              >
                Back to clients
              </Button>
            </>
          ) : (
            <>
              <Alert variant="destructive">
                <AlertTitle>Client could not be loaded</AlertTitle>
                <AlertDescription>
                  Something went wrong. Try again.
                </AlertDescription>
              </Alert>
              <Button
                variant="outline"
                onClick={() => void refetch()}
                disabled={isFetching}
              >
                Retry
              </Button>
            </>
          )}
        </ContentSurface>
      </div>
    );
  }

  const tabAllowed =
    tab === "overview" ||
    (tab === "services" ? canViewServices : client.canViewEngagements);
  const shownTab: Tab = tabAllowed ? tab : "overview";

  return (
    <Tabs
      value={shownTab}
      onValueChange={(next) =>
        setTab(isTab(next) ? next : "overview")
      }
      className="min-w-0 gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BackButton href={back} label="Clients" />
        {/* Tabs scroll sideways on phones, never the page (as on deals and companies). */}
        <div className="-m-1 max-w-[calc(100%+0.5rem)] overflow-x-auto overflow-y-hidden p-1 [scrollbar-width:none]">
          <TabsList className="max-md:group-data-horizontal/tabs:h-11" aria-label="Client details">
            <TabsTrigger value="overview" className="px-3">
              Overview
            </TabsTrigger>
            {client.canViewEngagements ? (
              <TabsTrigger value="billing" className="px-3">
                Billing
              </TabsTrigger>
            ) : null}
            {canViewServices ? (
              <TabsTrigger value="services" className="px-3">
                Services
              </TabsTrigger>
            ) : null}
            {client.canViewEngagements ? (
              <TabsTrigger value="engagement" className="px-3">
                Engagement
              </TabsTrigger>
            ) : null}
          </TabsList>
        </div>
      </div>
      <div className="flex flex-col gap-6">
        <ContentSurface className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-2">
            <h2 className="text-2xl font-semibold tracking-tight wrap-anywhere">
              {client.name}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <ClientStatusBadge status={client.status} />
              <span>Assigned to: {client.owner.name}</span>
            </div>
          </div>
          <Button
            variant="outline"
            nativeButton={false}
            render={<Link href={`/companies/${client.id}`} />}
          >
            <HugeiconsIcon
              icon={Building03Icon}
              strokeWidth={2}
              data-icon="inline-start"
            />
            Open company
          </Button>
        </ContentSurface>

        <TabsContent value="overview" keepMounted>
          <Activity mode={shownTab === "overview" ? "visible" : "hidden"}>
            <ClientOverview client={client} files={files} />
          </Activity>
        </TabsContent>
        {client.canViewEngagements ? (
          <TabsContent value="billing" className="min-w-0">
            <ClientBillingTab key={client.id} accountId={client.id} />
          </TabsContent>
        ) : null}
        {canViewServices ? (
          <TabsContent value="services" className="min-w-0">
            <ClientServicesTab key={client.id} accountId={client.id} />
          </TabsContent>
        ) : null}
        {client.canViewEngagements ? (
          <TabsContent value="engagement" className="min-w-0">
            <ClientEngagementsTab
              key={client.id}
              accountId={client.id}
              onOpenBilling={() => setTab("billing")}
            />
          </TabsContent>
        ) : null}
      </div>
    </Tabs>
  );
}
