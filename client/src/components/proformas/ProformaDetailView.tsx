"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Download04Icon,
  MoreHorizontalIcon,
  ViewIcon,
} from "@hugeicons/core-free-icons";
import { BackButton } from "@/components/common/BackButton";
import { MoneyValue } from "@/components/common/MoneyValue";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { AutoProformaNotice } from "@/components/proformas/AutoProformaNotice";
import { ProformaEditor } from "@/components/proformas/ProformaEditor";
import { ProformaOnlineSection } from "@/components/proformas/ProformaOnlineSection";
import { ProformaReadOnly } from "@/components/proformas/ProformaReadOnly";
import { ProformaStatusBadge } from "@/components/proformas/ProformaStatusBadge";
import {
  useProformaActions,
  type ProformaActions,
} from "@/components/proformas/useProformaActions";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { usePollWhileVisible } from "@/hooks/usePollWhileVisible";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { isApiError } from "@/lib/api-error";
import { formatMoney } from "@/lib/money";
import { formatDay } from "@/lib/deals";
import { useListReturnUrl } from "@/lib/list-return";
import { proformaFor } from "@/lib/proformas";
import { NO_DEAL_ACCESS } from "@/lib/quotations";
import { useGetProformaQuery } from "@/store/api/proformasApi";
import type { ProformaDetail } from "@/types";

const POLL_MS = 5000;
/** The automatic job is waited for at most this long; after that a reload shows the state. */
const AUTOMATIC_POLL_LIMIT_MS = 120_000;

/**
 * `/proformas/[id]`: a header with the number, status, deal, total, due date and the actions the
 * server allows, a line about the automatic first proforma, the online link of a sent one, then the
 * editor (a draft the reader may edit) or the read-only proforma. A proforma being sent, or held by
 * the automatic job, is polled every 5 seconds (at most 2 minutes for the job) while the page shows.
 */
export function ProformaDetailView({ id }: { id: string }) {
  const listUrl = useListReturnUrl("/proformas");
  const fromDeal = useSearchParams().get("from") === "deal";
  // While a send is running the page asks again every few seconds.
  const [pollMs, setPollMs] = useState(0);
  // Back on the tab, a sent proforma is read again. A draft is not: its editor holds unsaved edits.
  const [focusRefetch, setFocusRefetch] = useState(false);
  const { currentData, error, isLoading, isFetching, refetch } =
    useGetProformaQuery(id, {
      pollingInterval: pollMs,
      skipPollingIfUnfocused: true,
      refetchOnFocus: focusRefetch,
    });
  const wantedPoll = currentData?.sending ? POLL_MS : 0;
  if (wantedPoll !== pollMs) setPollMs(wantedPoll);
  const wantedFocus = currentData ? currentData.state !== "DRAFT" : false;
  if (wantedFocus !== focusRefetch) setFocusRefetch(wantedFocus);
  usePollWhileVisible({
    active: currentData?.automatic?.status === "PENDING",
    intervalMs: POLL_MS,
    limitMs: AUTOMATIC_POLL_LIMIT_MS,
    onTick: () => void refetch(),
  });
  const missing =
    isApiError(error) && (error.status === 404 || error.status === 400);
  const proforma = currentData;
  // Unsaved edits in the editor, tied to the version they were made on: a save or reload changes
  // `updatedAt`, so they stop counting by themselves.
  const [dirtyAt, setDirtyAt] = useState<string | null>(null);
  const dirty = Boolean(proforma && dirtyAt === proforma.updatedAt);

  const backHref =
    fromDeal && proforma?.deal.canOpen ? `/deals/${proforma.deal.id}` : listUrl;
  const backLabel = fromDeal && proforma?.deal.canOpen ? "Deal" : "Proformas";

  const router = useRouter();
  const actions = useProformaActions({
    onReload: () => void refetch(),
    onDeleted: (deleted) =>
      router.push(
        deleted.deal.canOpen ? `/deals/${deleted.deal.id}` : "/proformas",
      ),
  });

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <BackButton href={backHref} label={backLabel} />
      {isLoading || (!error && !proforma) ? (
        <div
          className="grid gap-4"
          aria-busy="true"
          aria-label="Loading proforma"
        >
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-96 w-full" />
        </div>
      ) : !proforma || missing ? (
        <ContentSurface className="grid justify-items-start gap-3">
          <Alert variant="destructive">
            <AlertTitle>
              {missing ? "Proforma not found" : "Proforma could not be loaded"}
            </AlertTitle>
            <AlertDescription>
              {missing
                ? "It may have been removed, or you may not have access to it."
                : "Something went wrong. Try again."}
            </AlertDescription>
          </Alert>
          {!missing ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              Retry
            </Button>
          ) : null}
        </ContentSurface>
      ) : (
        <>
          {error ? (
            <Alert variant="destructive">
              <AlertDescription className="flex flex-wrap items-center gap-3">
                Could not refresh the proforma.
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={isFetching}
                  onClick={() => void refetch()}
                >
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}
          <ProformaHeader proforma={proforma} actions={actions} dirty={dirty} />
          {/* Once paid, a note that the email did not arrive needs nobody any more. */}
          {proforma.automatic &&
          !(proforma.state === "PAID" && proforma.automatic.status === "NEEDS_ATTENTION") ? (
            <AutoProformaNotice
              automatic={proforma.automatic}
              pendingText="Being sent to the client…"
            />
          ) : null}
          {proforma.sentAt ? (
            <ContentSurface className="min-w-0">
              <ProformaOnlineSection proforma={proforma} actions={actions} />
            </ContentSurface>
          ) : null}
          <ContentSurface className="min-w-0">
            {proforma.state === "DRAFT" && proforma.actions.edit ? (
              <ProformaEditor
                key={proforma.updatedAt}
                proforma={proforma}
                onReload={() => void refetch()}
                onDirtyChange={(isDirty) =>
                  setDirtyAt(isDirty ? proforma.updatedAt : null)
                }
              />
            ) : (
              <ProformaReadOnly proforma={proforma} />
            )}
          </ContentSurface>
        </>
      )}
      {actions.dialogs}
    </div>
  );
}

function ProformaHeader({
  proforma,
  actions,
  dirty,
}: {
  proforma: ProformaDetail;
  actions: ProformaActions;
  /** The editor has unsaved edits. */
  dirty: boolean;
}) {
  const a = proforma.actions;
  const locked = proforma.sending;
  const draft = proforma.state === "DRAFT";
  const hasMenu =
    a.markSent || a.markPaid || a.clearPaid || a.cancel || a.delete;
  const dealLink = proforma.deal.canOpen ? (
    <Link
      href={`/deals/${proforma.deal.id}`}
      className="font-medium underline-offset-4 hover:underline"
    >
      {proforma.deal.title}
    </Link>
  ) : (
    <span className="font-medium" title={NO_DEAL_ACCESS}>
      {proforma.deal.title}
    </span>
  );

  return (
    <ContentSurface
      className="grid min-w-0 gap-5"
      aria-labelledby="proforma-heading"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h2
              id="proforma-heading"
              className="text-2xl font-semibold tracking-tight break-words tabular-nums"
            >
              {proforma.number}
            </h2>
            <ProformaStatusBadge
              state={proforma.state}
              testMode={proforma.testMode}
            />
            {locked ? <Badge variant="secondary">Sending…</Badge> : null}
          </div>
          <p className="text-sm text-muted-foreground">
            {dealLink}
            <span aria-hidden="true"> · </span>
            {proforma.deal.accountName}
            {proforma.deal.archived ? " (archived deal)" : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {a.send ? (
            <Button
              type="button"
              disabled={locked || dirty}
              onClick={() => actions.send(proforma)}
            >
              {draft ? "Send" : "Send again"}
            </Button>
          ) : null}
          <ButtonGroup>
          {a.download ? (
            <>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label="View PDF"
                      aria-busy={actions.viewing}
                      disabled={actions.viewing}
                      onClick={() => void actions.view(proforma)}
                    />
                  }
                >
                  <HugeiconsIcon
                    icon={ViewIcon}
                    strokeWidth={2}
                    className={actions.viewing ? "animate-pulse" : undefined}
                  />
                </TooltipTrigger>
                <TooltipContent>View PDF</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label="Download PDF"
                      aria-busy={actions.downloading}
                      disabled={actions.downloading}
                      onClick={() => void actions.download(proforma)}
                    />
                  }
                >
                  <HugeiconsIcon
                    icon={Download04Icon}
                    strokeWidth={2}
                    className={actions.downloading ? "animate-pulse" : undefined}
                  />
                </TooltipTrigger>
                <TooltipContent>Download PDF</TooltipContent>
              </Tooltip>
            </>
          ) : null}
          {hasMenu ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="More actions"
                    disabled={locked}
                  />
                }
              >
                <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuGroup>
                  {a.markSent ? (
                    <DropdownMenuItem
                      disabled={dirty}
                      onClick={() => actions.markSent(proforma)}
                    >
                      Mark as sent
                    </DropdownMenuItem>
                  ) : null}
                  {a.markPaid ? (
                    <DropdownMenuItem onClick={() => actions.markPaid(proforma)}>
                      Mark as paid
                    </DropdownMenuItem>
                  ) : null}
                  {a.clearPaid ? (
                    <DropdownMenuItem onClick={() => actions.clearPaid(proforma)}>
                      Clear the paid mark
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuGroup>
                {a.cancel || a.delete ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuGroup>
                      {a.cancel ? (
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() => actions.cancel(proforma)}
                        >
                          Cancel proforma
                        </DropdownMenuItem>
                      ) : null}
                      {a.delete ? (
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() => actions.remove(proforma)}
                        >
                          Delete draft
                        </DropdownMenuItem>
                      ) : null}
                    </DropdownMenuGroup>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          </ButtonGroup>
        </div>
      </div>

      <dl className="grid gap-4 sm:grid-cols-3">
        <div className="grid gap-0.5">
          <dt className="text-xs text-muted-foreground">Total</dt>
          <dd className="text-2xl font-semibold">
            <MoneyValue
              amount={proforma.total}
              currency={proforma.currency}
              interval="ONE_TIME"
            />
          </dd>
        </div>
        <div className="grid gap-0.5">
          <dt className="text-xs text-muted-foreground">Due date</dt>
          <dd className="text-sm">
            <time dateTime={proforma.dueOn}>{formatDay(proforma.dueOn)}</time>
            {proforma.paidOn ? (
              <span className="ms-1.5 text-muted-foreground">
                (paid on {formatDay(proforma.paidOn)})
              </span>
            ) : null}
          </dd>
        </div>
        <div className="grid gap-0.5">
          <dt className="text-xs text-muted-foreground">For</dt>
          <dd className="text-sm">{proformaFor(proforma)}</dd>
        </div>
      </dl>
      {proforma.periodMoney && proforma.periodMoney.status === "PAID" && proforma.state !== "PAID" ? (
        <p className="text-sm text-muted-foreground">Paid on the period.</p>
      ) : proforma.periodMoney && proforma.periodMoney.status === "PARTIAL" ? (
        <p className="text-sm text-muted-foreground tabular-nums">
          Partly paid: {formatMoney(proforma.periodMoney.paid, proforma.periodMoney.currency)} of{" "}
          {formatMoney(proforma.periodMoney.total, proforma.periodMoney.currency)}
        </p>
      ) : null}
      {dirty && (a.send || a.markSent) ? (
        <p role="status" className="text-sm text-muted-foreground">
          Save your changes first
        </p>
      ) : null}
      {locked ? (
        <p role="status" className="text-sm text-muted-foreground">
          This proforma is being sent. This page updates by itself.
        </p>
      ) : null}
    </ContentSurface>
  );
}
