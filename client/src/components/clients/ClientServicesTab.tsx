"use client";

import { useEffect, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, Alert02Icon } from "@hugeicons/core-free-icons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PermissionGate } from "@/components/auth/PermissionGate";
import {
  ClientServiceActionsMenu,
  type ClientServiceAction,
} from "@/components/services/ClientServiceActionsMenu";
import {
  ClientServiceFormDialog,
  type ClientServiceFormTarget,
} from "@/components/services/ClientServiceFormDialog";
import { ClientServiceSheet } from "@/components/services/ClientServiceSheet";
import { ClientServiceStatusBadge } from "@/components/services/ClientServiceStatusBadge";
import {
  ReassignWorkDialog,
  type ReassignTarget,
} from "@/components/services/ReassignWorkDialog";
import { ServiceAssignee } from "@/components/services/ServiceAssignee";
import { ServiceDueBadge } from "@/components/services/ServiceDueBadge";
import {
  EndServiceDialog,
  PauseServiceDialog,
  ResumeServiceDialog,
} from "@/components/services/ServiceLifecycleDialogs";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { usePermission } from "@/hooks/usePermission";
import { BILLING_INTERVAL_LABEL } from "@/lib/deals";
import { dueRuleText } from "@/lib/service-work";
import { useListClientServicesQuery } from "@/store/api/clientServicesApi";
import type { ClientServiceItem } from "@/types";

/**
 * "Services" tab of the client page: what the firm does for this client, who does it, and what is
 * next due. Add, change, reassign, pause, resume and end show only as the server allows (`actions`)
 * and the reader's rights. Before the first payment the services only wait: "Services start with
 * the first payment". Mount only while open.
 */
export function ClientServicesTab({ accountId }: { accountId: string }) {
  const { data, isLoading, isError, isFetching, refetch } =
    useListClientServicesQuery({ accountIds: accountId, limit: 100, sort: "service" });
  const canViewCatalog = usePermission("CATALOG", "view");
  const [openId, setOpenId] = useState<string | null>(null);

  const form = useExitableDialog<ClientServiceFormTarget>();
  const reassign = useExitableDialog<ReassignTarget>();
  const pause = useExitableDialog<ClientServiceItem>();
  const resume = useExitableDialog<ClientServiceItem>();
  const end = useExitableDialog<ClientServiceItem>();
  const { hide: hideForm } = form;
  const { hide: hideReassign } = reassign;
  const { hide: hidePause } = pause;
  const { hide: hideResume } = resume;
  const { hide: hideEnd } = end;
  useEffect(
    () => () => {
      hideForm();
      hideReassign();
      hidePause();
      hideResume();
      hideEnd();
    },
    [hideForm, hideReassign, hidePause, hideResume, hideEnd],
  );

  function act(action: ClientServiceAction, service: ClientServiceItem) {
    if (action === "change") form.show({ kind: "change", service });
    else if (action === "assign") reassign.show({ kind: "service", service });
    else if (action === "pause") pause.show(service);
    else if (action === "resume") resume.show(service);
    else end.show(service);
  }

  const items = data?.items ?? [];
  const allWaiting = items.length > 0 && items.every((s) => s.status === "WAITING");
  // Add service only once the client has started: at least one listed service is not waiting.
  const canAdd = items.some((s) => s.status !== "WAITING");

  let content;
  if (isLoading) {
    content = (
      <div aria-busy="true" aria-label="Loading services" className="grid gap-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    );
  } else if (isError || !data) {
    content = (
      <div className="grid justify-items-start gap-3">
        <Alert variant="destructive">
          <AlertTitle>Services could not be loaded</AlertTitle>
          <AlertDescription>Something went wrong. Try again.</AlertDescription>
        </Alert>
        <Button
          className="max-md:h-11"
          type="button"
          variant="outline"
          disabled={isFetching}
          onClick={() => void refetch()}
        >
          Retry
        </Button>
      </div>
    );
  } else if (items.length === 0) {
    content = (
      <p className="text-sm text-muted-foreground">
        No services yet. Choose the services when you set up the client from a
        deal, or add one here once the first payment is recorded.
      </p>
    );
  } else {
    content = (
      <ul className="divide-y divide-border/60">
        {items.map((service) => (
          <li
            key={service.id}
            className="grid gap-x-4 gap-y-1.5 py-3 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,1fr)_auto_auto] md:items-center"
          >
            <div className="min-w-0">
              <button
                type="button"
                className="block max-w-full truncate rounded-sm text-start font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11"
                onClick={() => setOpenId(service.id)}
              >
                {service.service.name}
                <span className="sr-only">, open details</span>
              </button>
              <p className="truncate text-xs text-muted-foreground">
                {BILLING_INTERVAL_LABEL[service.frequency]} ·{" "}
                {dueRuleText(service.dueRule, service.frequency)}
              </p>
            </div>
            <div className="min-w-0 text-sm">
              {service.assignee ? (
                <ServiceAssignee person={service.assignee} className="text-sm" />
              ) : (
                <span className="flex flex-wrap items-center gap-2">
                  <span className="flex items-center gap-1 font-medium">
                    <HugeiconsIcon
                      icon={Alert02Icon}
                      strokeWidth={2}
                      aria-hidden
                      className="size-4"
                    />
                    Not assigned
                  </span>
                  {service.actions.assign ? (
                    <PermissionGate module="CLIENT_SERVICES" action="assign">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="max-md:h-11"
                        onClick={() => act("assign", service)}
                      >
                        Assign
                      </Button>
                    </PermissionGate>
                  ) : null}
                </span>
              )}
            </div>
            <div className="min-w-0">
              {service.nextDue ? (
                <ServiceDueBadge
                  dueDate={service.nextDue.dueDate}
                  overdue={service.nextDue.overdue}
                  status={service.nextDue.status}
                />
              ) : (
                <span className="text-xs text-muted-foreground">
                  {service.status === "WAITING" ? "Not planned yet" : "Nothing due"}
                </span>
              )}
            </div>
            <div>
              {service.status === "ACTIVE" ? null : (
                <ClientServiceStatusBadge status={service.status} />
              )}
            </div>
            <div className="justify-self-end">
              <ClientServiceActionsMenu service={service} onAction={act} />
            </div>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <ContentSurface aria-label="Services" className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-medium">Services</h3>
        {!canAdd || !canViewCatalog ? null : (
          <PermissionGate module="CLIENT_SERVICES" action="create">
            <Button
              type="button"
              className="max-md:h-11"
              onClick={() =>
                form.show({
                  kind: "add",
                  accountId,
                  existingServiceIds: items.map((s) => s.service.id),
                })
              }
            >
              <HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />
              Add service
            </Button>
          </PermissionGate>
        )}
      </div>
      {allWaiting ? (
        <p className="rounded-xl bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
          Services start with the first payment. Until then you can change who
          does them.
        </p>
      ) : null}
      {content}

      <ClientServiceSheet
        serviceId={openId}
        onClose={() => setOpenId(null)}
        onAction={act}
      />
      <ClientServiceFormDialog
        open={form.open}
        session={form.session}
        target={form.value}
        onClose={form.hide}
        onExited={form.clear}
      />
      <ReassignWorkDialog
        open={reassign.open}
        session={reassign.session}
        target={reassign.value}
        onClose={reassign.hide}
        onExited={reassign.clear}
      />
      <PauseServiceDialog
        open={pause.open}
        session={pause.session}
        service={pause.value}
        onClose={pause.hide}
        onExited={pause.clear}
      />
      <ResumeServiceDialog
        open={resume.open}
        session={resume.session}
        service={resume.value}
        onClose={resume.hide}
        onExited={resume.clear}
      />
      <EndServiceDialog
        open={end.open}
        session={end.session}
        service={end.value}
        onClose={end.hide}
        onExited={end.clear}
      />
    </ContentSurface>
  );
}
