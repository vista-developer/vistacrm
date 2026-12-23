"use client";

import { useState } from "react";
import { skipToken } from "@reduxjs/toolkit/query";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Edit02Icon,
  PauseIcon,
  PlayIcon,
  StopIcon,
  UserSwitchIcon,
} from "@hugeicons/core-free-icons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Detail } from "@/components/common/DetailFields";
import {
  useAllowedServiceActions,
  type ClientServiceActionHandler,
} from "@/components/services/ClientServiceActionsMenu";
import { ClientServiceStatusBadge } from "@/components/services/ClientServiceStatusBadge";
import { ServiceAssignee } from "@/components/services/ServiceAssignee";
import { ServiceCycleTable } from "@/components/services/ServiceCycleTable";
import { ServiceDueBadge } from "@/components/services/ServiceDueBadge";
import { ServiceWorkSheet } from "@/components/services/ServiceWorkSheet";
import { isApiError } from "@/lib/api-error";
import { BILLING_INTERVAL_LABEL } from "@/lib/deals";
import { shortDay } from "@/lib/engagements";
import { NO_CLIENT_ACCESS, dueRuleText } from "@/lib/service-work";
import {
  useGetClientServiceQuery,
  useListServiceCyclesQuery,
} from "@/store/api/clientServicesApi";
import type { ClientServiceItem } from "@/types";

const ALL_STATUSES =
  "NOT_STARTED,WAITING_DOCUMENTS,IN_PROGRESS,IN_REVIEW,DONE,SKIPPED";

function WorkList({
  serviceId,
  onOpen,
}: {
  serviceId: string;
  onOpen: (id: string) => void;
}) {
  const { data, isLoading, isError, isFetching, refetch } =
    useListServiceCyclesQuery({
      clientServiceIds: serviceId,
      statuses: ALL_STATUSES,
      sort: "dueDate",
      order: "desc",
      limit: 50,
    });
  if (isLoading) {
    return (
      <div aria-busy="true" aria-label="Loading work" className="grid gap-2">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <Alert variant="destructive">
        <AlertDescription className="flex flex-wrap items-center gap-3">
          The work could not be loaded.
          <Button
            type="button"
            size="sm"
            className="max-md:h-11"
            variant="secondary"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            Retry
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  if (data.items.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No work yet. Work appears 30 days before its period starts, once
        someone is assigned.
      </p>
    );
  }
  return (
    <div className="-mx-4 grid">
      <ServiceCycleTable items={data.items} onOpen={onOpen} compact />
      {data.total > data.items.length ? (
        <p className="px-4 pt-2 text-xs text-muted-foreground">
          Showing the latest {data.items.length} of {data.total}.
        </p>
      ) : null}
    </div>
  );
}

function Body({
  service,
  onAction,
  onOpenWork,
}: {
  service: ClientServiceItem;
  onAction: ClientServiceActionHandler;
  onOpenWork: (id: string) => void;
}) {
  const allowed = useAllowedServiceActions(service);
  const rule = dueRuleText(service.dueRule, service.frequency);
  return (
    <div className="grid min-w-0 gap-5 overflow-y-auto p-4 pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <ClientServiceStatusBadge status={service.status} />
        {service.nextDue ? (
          <ServiceDueBadge
            dueDate={service.nextDue.dueDate}
            overdue={service.nextDue.overdue}
            status={service.nextDue.status}
          />
        ) : null}
      </div>

      {Object.values(allowed).some(Boolean) ? (
        <ButtonGroup aria-label="Change this service" className="flex-wrap">
          {allowed.change ? (
            <Button
              type="button"
              variant="outline"
              className="max-md:h-11"
              onClick={() => onAction("change", service)}
            >
              <HugeiconsIcon icon={Edit02Icon} strokeWidth={2} data-icon="inline-start" />
              Change
            </Button>
          ) : null}
          {allowed.assign ? (
            <Button
              type="button"
              variant="outline"
              className="max-md:h-11"
              onClick={() => onAction("assign", service)}
            >
              <HugeiconsIcon icon={UserSwitchIcon} strokeWidth={2} data-icon="inline-start" />
              Reassign
            </Button>
          ) : null}
          {allowed.pause ? (
            <Button
              type="button"
              variant="outline"
              className="max-md:h-11"
              onClick={() => onAction("pause", service)}
            >
              <HugeiconsIcon icon={PauseIcon} strokeWidth={2} data-icon="inline-start" />
              Pause
            </Button>
          ) : null}
          {allowed.resume ? (
            <Button
              type="button"
              variant="outline"
              className="max-md:h-11"
              onClick={() => onAction("resume", service)}
            >
              <HugeiconsIcon icon={PlayIcon} strokeWidth={2} data-icon="inline-start" />
              Resume
            </Button>
          ) : null}
          {allowed.end ? (
            <Button
              type="button"
              variant="outline"
              className="max-md:h-11"
              onClick={() => onAction("end", service)}
            >
              <HugeiconsIcon icon={StopIcon} strokeWidth={2} data-icon="inline-start" />
              End
            </Button>
          ) : null}
        </ButtonGroup>
      ) : null}

      <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
        <Detail label="How often">
          {BILLING_INTERVAL_LABEL[service.frequency]}
        </Detail>
        <Detail label="Who does it">
          <ServiceAssignee person={service.assignee} className="text-sm" />
        </Detail>
        <Detail label="First period starts">
          <time dateTime={service.startDate}>{shortDay(service.startDate)}</time>
        </Detail>
        <Detail label="Ends">
          {service.endDate ? (
            <time dateTime={service.endDate}>{shortDay(service.endDate)}</time>
          ) : (
            <span className="text-muted-foreground">Until stopped</span>
          )}
        </Detail>
        <Detail label="Due">
          {rule}
          <span className="block text-xs text-muted-foreground">
            {service.dueRule.fromCatalog
              ? "From the service catalog"
              : "Set for this client"}
          </span>
        </Detail>
        <Detail label="Open work">{service.openWork}</Detail>
      </dl>

      {service.status === "WAITING" ? (
        <p className="text-sm text-muted-foreground">
          Services start with the first payment.
        </p>
      ) : null}

      <section aria-label="Work" className="grid gap-2">
        <h3 className="text-sm font-medium">Work</h3>
        <WorkList serviceId={service.id} onOpen={onOpenWork} />
      </section>
    </div>
  );
}

/**
 * The side sheet of one client service: how often, who does it, the due rule, its work, and the
 * actions the server allows. The actions open dialogs that the Services tab hosts (`onAction`).
 */
export function ClientServiceSheet({
  serviceId,
  onClose,
  onAction,
}: {
  /** The open service, or null when closed. */
  serviceId: string | null;
  onClose: () => void;
  onAction: ClientServiceActionHandler;
}) {
  const { data, error, isLoading, isFetching, refetch } =
    useGetClientServiceQuery(serviceId ?? skipToken);
  const [openWork, setOpenWork] = useState<string | null>(null);
  const gone =
    isApiError(error) && (error.status === 404 || error.status === 400);
  return (
    <>
      <Sheet
        open={serviceId !== null}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
      >
        <SheetContent className="w-full data-[side=right]:w-full data-[side=right]:sm:max-w-xl motion-reduce:transition-none motion-reduce:duration-0">
          <SheetHeader className="pe-12">
            <SheetTitle>{data ? data.service.name : "Service"}</SheetTitle>
            <SheetDescription>
              {data
                ? `For ${data.client.name ?? NO_CLIENT_ACCESS}`
                : "How it is done, who does it and its work."}
            </SheetDescription>
          </SheetHeader>
          {isLoading ? (
            <div aria-busy="true" aria-label="Loading service" className="grid gap-3 p-4">
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-32 w-full" />
            </div>
          ) : data ? (
            <Body
              key={data.id}
              service={data}
              onAction={onAction}
              onOpenWork={setOpenWork}
            />
          ) : (
            <div className="grid justify-items-start gap-3 p-4">
              <Alert variant="destructive">
                <AlertDescription>
                  {gone
                    ? "This service is not available."
                    : "The service could not be loaded."}
                </AlertDescription>
              </Alert>
              {gone ? (
                <Button type="button" variant="outline" onClick={onClose} className="max-md:h-11">
                  Close
                </Button>
              ) : (
                <Button
                  className="max-md:h-11"
                  type="button"
                  variant="outline"
                  disabled={isFetching}
                  onClick={() => void refetch()}
                >
                  Retry
                </Button>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
      <ServiceWorkSheet workId={openWork} onClose={() => setOpenWork(null)} />
    </>
  );
}
