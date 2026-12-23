"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Download04Icon,
  InformationCircleIcon,
  MoreHorizontalIcon,
  ViewIcon,
} from "@hugeicons/core-free-icons";
import { BackButton } from "@/components/common/BackButton";
import { MoneyValue } from "@/components/common/MoneyValue";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { CreateProformaButton } from "@/components/proformas/CreateProformaButton";
import { DocumentStatusBadge } from "@/components/quotations/DocumentStatusBadge";
import { PaymentStatusBadge } from "@/components/quotations/PaymentStatusBadge";
import { QuotationEditor } from "@/components/quotations/QuotationEditor";
import { QuotationProformaBlock } from "@/components/quotations/QuotationProformaBlock";
import { QuotationOnlineSection } from "@/components/quotations/QuotationOnlineSection";
import { QuotationReadOnly } from "@/components/quotations/QuotationReadOnly";
import { useQuotationActions } from "@/components/quotations/useQuotationActions";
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
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { isApiError } from "@/lib/api-error";
import { formatDay } from "@/lib/deals";
import { useListReturnUrl } from "@/lib/list-return";
import {
  NO_DEAL_ACCESS,
  relativeDays,
  versionLabel,
} from "@/lib/quotations";
import {
  useGetQuotationQuery,
  useListDealQuotationsQuery,
} from "@/store/api/quotationsApi";
import type { QuotationDetail } from "@/types";

const POLL_MS = 5000;
/** The automatic job is waited for at most this long; after that a reload shows the state. */
const AUTOMATIC_POLL_LIMIT_MS = 120_000;

/**
 * `/quotations/[id]`: a header with the number, status, deal, total and the actions the server
 * allows, then the editor (a draft the reader may edit) or the read-only quotation. A version being
 * sent is polled every 5 seconds until the send ends.
 */
export function QuotationDetailView({ id }: { id: string }) {
  const listUrl = useListReturnUrl("/quotations");
  const fromDeal = useSearchParams().get("from") === "deal";
  // While a send is running the page asks again every few seconds.
  const [pollMs, setPollMs] = useState(0);
  // Back on the tab, a sent version is read again, so an online acceptance shows at once. A draft
  // is not: its editor holds unsaved edits.
  const [focusRefetch, setFocusRefetch] = useState(false);
  const { currentData, error, isLoading, isFetching, refetch } =
    useGetQuotationQuery(id, {
      pollingInterval: pollMs,
      skipPollingIfUnfocused: true,
      refetchOnFocus: focusRefetch,
    });
  const wantedPoll = currentData?.sending ? POLL_MS : 0;
  if (wantedPoll !== pollMs) setPollMs(wantedPoll);
  const wantedFocus = currentData ? currentData.status !== "DRAFT" : false;
  if (wantedFocus !== focusRefetch) setFocusRefetch(wantedFocus);
  usePollWhileVisible({
    active: currentData?.firstPayment?.automatic?.status === "PENDING",
    intervalMs: POLL_MS,
    limitMs: AUTOMATIC_POLL_LIMIT_MS,
    onTick: () => void refetch(),
  });
  const missing =
    isApiError(error) && (error.status === 404 || error.status === 400);
  const quotation = currentData;

  const backHref =
    fromDeal && quotation?.deal.canOpen ? `/deals/${quotation.deal.id}` : listUrl;
  const backLabel = fromDeal && quotation?.deal.canOpen ? "Deal" : "Quotations";

  const router = useRouter();
  const actions = useQuotationActions({
    onReload: () => void refetch(),
    onDeleted: (deleted) =>
      router.push(
        deleted.deal.canOpen ? `/deals/${deleted.deal.id}` : "/quotations",
      ),
  });

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <BackButton href={backHref} label={backLabel} />
      {isLoading || (!error && !quotation) ? (
        <div
          className="grid gap-4"
          aria-busy="true"
          aria-label="Loading quotation"
        >
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-96 w-full" />
        </div>
      ) : !quotation || missing ? (
        <ContentSurface className="grid justify-items-start gap-3">
          <Alert variant="destructive">
            <AlertTitle>
              {missing ? "Quotation not found" : "Quotation could not be loaded"}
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
                Could not refresh the quotation.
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
          <QuotationHeader quotation={quotation} actions={actions} />
          {quotation.isLatest ? null : <OlderVersionNotice quotation={quotation} />}
          <QuotationProformaBlock quotation={quotation} />
          <ContentSurface className="min-w-0">
            {quotation.status === "DRAFT" && quotation.actions.edit ? (
              <QuotationEditor
                key={quotation.updatedAt}
                quotation={quotation}
                onReload={() => void refetch()}
              />
            ) : (
              <div className="grid min-w-0 gap-8">
                {quotation.status === "SENT" || quotation.status === "ACCEPTED" ? (
                  <QuotationOnlineSection quotation={quotation} actions={actions} />
                ) : null}
                <QuotationReadOnly quotation={quotation} />
              </div>
            )}
          </ContentSurface>
        </>
      )}
      {actions.dialogs}
    </div>
  );
}

function OlderVersionNotice({ quotation }: { quotation: QuotationDetail }) {
  const versions = useListDealQuotationsQuery(quotation.deal.id);
  const latest = versions.data?.items[0];
  return (
    <Alert>
      <HugeiconsIcon icon={InformationCircleIcon} aria-hidden="true" />
      <AlertTitle>This is version {quotation.version}</AlertTitle>
      <AlertDescription>
        {latest ? (
          <>
            Version {latest.version} is the latest.{" "}
            <Link
              href={`/quotations/${latest.id}`}
              className="font-medium underline underline-offset-4"
            >
              Open version {latest.version}
            </Link>
          </>
        ) : (
          "A newer version exists."
        )}
      </AlertDescription>
    </Alert>
  );
}

type Actions = ReturnType<typeof useQuotationActions>;

function QuotationHeader({
  quotation,
  actions,
}: {
  quotation: QuotationDetail;
  actions: Actions;
}) {
  const today = useCompanyToday();
  const a = quotation.actions;
  const locked = quotation.sending;
  const hasMenu = a.markSent || a.accept || a.reject || a.revise || a.delete;
  // Accepted, with no live first proforma and no automatic job on its way.
  const first = quotation.firstPayment;
  const canCreateProforma =
    quotation.status === "ACCEPTED" &&
    first !== null &&
    first.proforma === null &&
    first.automatic?.status !== "PENDING";
  const reviseFirst =
    a.revise && (quotation.status === "REJECTED" || quotation.status === "EXPIRED");
  const dealLink = quotation.deal.canOpen ? (
    <Link
      href={`/deals/${quotation.deal.id}`}
      className="font-medium underline-offset-4 hover:underline"
    >
      {quotation.deal.title}
    </Link>
  ) : (
    <span className="font-medium" title={NO_DEAL_ACCESS}>
      {quotation.deal.title}
    </span>
  );

  return (
    <ContentSurface
      className="grid min-w-0 gap-5"
      aria-labelledby="quotation-heading"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h2
              id="quotation-heading"
              className="text-2xl font-semibold tracking-tight break-words tabular-nums"
            >
              {versionLabel(quotation.number, quotation.version)}
            </h2>
            <DocumentStatusBadge status={quotation.status} />
            <PaymentStatusBadge payment={quotation.payment} />
            {locked ? <Badge variant="secondary">Sending…</Badge> : null}
          </div>
          <p className="text-sm text-muted-foreground">
            {dealLink}
            <span aria-hidden="true"> · </span>
            {quotation.deal.accountName}
            {quotation.deal.archived ? " (archived deal)" : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {a.send ? (
            <Button
              type="button"
              disabled={locked}
              onClick={() => actions.send(quotation)}
            >
              {quotation.status === "DRAFT" ? "Send" : "Send again"}
            </Button>
          ) : null}
          {reviseFirst ? (
            <Button
              type="button"
              disabled={locked || actions.revising}
              onClick={() => void actions.revise(quotation)}
            >
              {actions.revising ? "Creating…" : "Revise"}
            </Button>
          ) : null}
          {canCreateProforma ? (
            <CreateProformaButton dealId={quotation.deal.id} variant="default" />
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
                      onClick={() => void actions.view(quotation)}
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
                      onClick={() => void actions.download(quotation)}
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
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuGroup>
                  {a.markSent ? (
                    <DropdownMenuItem onClick={() => actions.markSent(quotation)}>
                      Mark as sent
                    </DropdownMenuItem>
                  ) : null}
                  {a.accept ? (
                    <DropdownMenuItem onClick={() => actions.accept(quotation)}>
                      Accept
                    </DropdownMenuItem>
                  ) : null}
                  {a.reject ? (
                    <DropdownMenuItem onClick={() => actions.reject(quotation)}>
                      Reject
                    </DropdownMenuItem>
                  ) : null}
                  {a.revise && !reviseFirst ? (
                    <DropdownMenuItem
                      disabled={actions.revising}
                      onClick={() => void actions.revise(quotation)}
                    >
                      Revise
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuGroup>
                {a.delete ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuGroup>
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() => actions.remove(quotation)}
                      >
                        Delete draft
                      </DropdownMenuItem>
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
              amount={quotation.total}
              currency={quotation.currency}
              interval={quotation.billingInterval}
            />
          </dd>
        </div>
        <div className="grid gap-0.5">
          <dt className="text-xs text-muted-foreground">Valid until</dt>
          <dd className="text-sm">
            <time dateTime={quotation.validUntil}>
              {formatDay(quotation.validUntil)}
            </time>
            {quotation.status === "SENT" ? (
              <span className="ms-1.5 text-muted-foreground">
                ({relativeDays(today, quotation.validUntil)})
              </span>
            ) : null}
          </dd>
        </div>
        <div className="grid gap-0.5">
          <dt className="text-xs text-muted-foreground">Created by</dt>
          <dd className="text-sm">{quotation.createdBy.name}</dd>
        </div>
      </dl>
      {locked ? (
        <p role="status" className="text-sm text-muted-foreground">
          This quotation is being sent. This page updates by itself.
        </p>
      ) : null}
    </ContentSurface>
  );
}
