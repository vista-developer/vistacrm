"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Download04Icon,
  MoreHorizontalIcon,
  ViewIcon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { MoneyValue } from "@/components/common/MoneyValue";
import { CreateQuotationDialog } from "@/components/quotations/CreateQuotationDialog";
import { DocumentStatusBadge } from "@/components/quotations/DocumentStatusBadge";
import { PaymentStatusBadge } from "@/components/quotations/PaymentStatusBadge";
import {
  useQuotationActions,
  type QuotationActions,
} from "@/components/quotations/useQuotationActions";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { useInstantDay } from "@/hooks/useInstantDay";
import { isApiError } from "@/lib/api-error";
import { formatDay } from "@/lib/deals";
import { versionLabel } from "@/lib/quotations";
import {
  useCreateQuotationMutation,
  useGetQuotationQuery,
  useListDealQuotationsQuery,
} from "@/store/api/quotationsApi";
import { useQuotationTemplateOptionsQuery } from "@/store/api/quotationTemplatesApi";
import type { DealDetail, QuotationDetail } from "@/types";

/** Why a quotation can't be created, from what the deal page already knows; null for "no permission". */
function cannotCreateReason(deal: DealDetail): string | null {
  if (deal.archivedAt) return "Unarchive the deal first";
  if (deal.stage.type !== "OPEN") return "The deal is closed";
  return null;
}

/**
 * The deal's Quotations tab: no quotation yet shows "Create quotation"; otherwise every version,
 * newest first, with Send, Revise and Download for the latest. Mount it only while the tab is
 * open (the tab panel does), so the queries run once the tab is opened.
 */
export function DealQuotationsTab({ deal }: { deal: DealDetail }) {
  const router = useRouter();
  const dayOf = useInstantDay();
  const { data, isLoading, isFetching, isError, refetch } =
    useListDealQuotationsQuery(deal.id);
  const [create, { isLoading: creating }] = useCreateQuotationMutation();
  // The template choices; only needed by someone who can create.
  const templates = useQuotationTemplateOptionsQuery(undefined, {
    skip: !data?.canCreate,
  });
  const templateDialog = useExitableDialog<true>();
  const { hide: hideTemplateDialog } = templateDialog;
  useEffect(() => hideTemplateDialog, [hideTemplateDialog]);
  const latest = data?.items[0];
  const actions = useQuotationActions({
    onReload: () => void refetch(),
    onDeleted: () => void refetch(),
  });

  /** More than one active template: ask which. Otherwise (or when the choices did not load) the default is used. */
  function startCreate() {
    if (creating) return;
    if (templates.data && templates.data.length > 1) {
      templateDialog.show(true);
      return;
    }
    void createQuotation();
  }

  async function createQuotation() {
    if (creating) return;
    try {
      const created = await create({ dealId: deal.id }).unwrap();
      router.push(`/quotations/${created.id}?from=deal`);
    } catch (failure) {
      toast.error(
        isApiError(failure)
          ? failure.message
          : "Could not create the quotation. Try again.",
      );
    }
  }

  if (isLoading) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading quotations"
        className="flex flex-col gap-2"
      >
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-11 w-full" />
        ))}
      </div>
    );
  }
  if (!data) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Alert variant="destructive">
          <AlertTitle>Quotations could not be loaded</AlertTitle>
          <AlertDescription>
            {isError ? "Something went wrong. Try again." : "Loading…"}
          </AlertDescription>
        </Alert>
        <Button
          variant="secondary"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          Retry
        </Button>
      </div>
    );
  }
  if (data.items.length === 0) {
    const reason = data.canCreate ? null : cannotCreateReason(deal);
    return (
      <div className="flex flex-col items-start gap-3 rounded-xl bg-muted/40 p-6">
        <p className="text-sm text-muted-foreground">No quotation yet.</p>
        {data.canCreate ? (
          <Button
            type="button"
            disabled={creating || templates.isLoading}
            onClick={startCreate}
          >
            {creating ? "Creating…" : "Create quotation"}
          </Button>
        ) : reason ? (
          <p className="text-sm text-muted-foreground">{reason}</p>
        ) : null}
        <CreateQuotationDialog
          open={templateDialog.open}
          session={templateDialog.session}
          dealId={deal.id}
          options={templates.data ?? []}
          onClose={templateDialog.hide}
          onExited={templateDialog.clear}
          onCreated={(created) => router.push(`/quotations/${created.id}?from=deal`)}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {isError ? (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center gap-3">
            Quotations could not be refreshed. The list may be out of date.
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void refetch()}
              disabled={isFetching}
            >
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      <Table aria-label={`Quotations of ${deal.title}`}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Version</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-end">Total</TableHead>
            <TableHead className="max-sm:hidden">Valid until</TableHead>
            <TableHead className="max-sm:hidden">Sent</TableHead>
            <TableHead className="w-px">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.items.map((quotation, index) => (
            <TableRow key={quotation.id} className="h-12">
              <TableCell className="py-0">
                <Link
                  href={`/quotations/${quotation.id}?from=deal`}
                  className="font-medium whitespace-nowrap tabular-nums underline-offset-4 hover:underline"
                >
                  {versionLabel(quotation.number, quotation.version)}
                </Link>
              </TableCell>
              <TableCell className="py-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <DocumentStatusBadge status={quotation.status} />
                  <PaymentStatusBadge payment={quotation.payment} />
                </div>
              </TableCell>
              <TableCell className="py-0 text-end">
                <MoneyValue
                  amount={quotation.total}
                  currency={quotation.currency}
                  interval={quotation.billingInterval}
                />
              </TableCell>
              <TableCell className="py-0 whitespace-nowrap max-sm:hidden">
                <time dateTime={quotation.validUntil}>
                  {formatDay(quotation.validUntil)}
                </time>
              </TableCell>
              <TableCell className="py-0 whitespace-nowrap max-sm:hidden">
                {quotation.sentAt ? (
                  <time dateTime={quotation.sentAt}>{dayOf(quotation.sentAt)}</time>
                ) : (
                  <span className="text-muted-foreground">Not sent</span>
                )}
              </TableCell>
              <TableCell className="py-0">
                {index === 0 && latest ? (
                  <LatestActions id={latest.id} actions={actions} />
                ) : null}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {actions.dialogs}
    </div>
  );
}

/** Send, Revise and Download for the latest version. Their availability is the server's `actions`. */
function LatestActions({
  id,
  actions,
}: {
  id: string;
  actions: QuotationActions;
}) {
  const { currentData: quotation } = useGetQuotationQuery(id);
  if (!quotation) return null;
  const a = quotation.actions;
  const locked = quotation.sending;
  const hasAny = a.send || a.revise || a.download;
  if (!hasAny) return null;
  return (
    <>
      <div className="flex justify-end gap-2 max-md:hidden">
        {a.send ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={locked}
            onClick={() => actions.send(quotation)}
          >
            {quotation.status === "DRAFT" ? "Send" : "Send again"}
          </Button>
        ) : null}
        {a.revise ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={locked || actions.revising}
            onClick={() => void actions.revise(quotation)}
          >
            Revise
          </Button>
        ) : null}
        {a.download ? (
          <ButtonGroup>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={actions.viewing}
            onClick={() => void actions.view(quotation)}
          >
            <HugeiconsIcon
              icon={ViewIcon}
              strokeWidth={2}
              data-icon="inline-start"
            />
            View
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={actions.downloading}
            onClick={() => void actions.download(quotation)}
          >
            <HugeiconsIcon
              icon={Download04Icon}
              strokeWidth={2}
              data-icon="inline-start"
            />
            PDF
          </Button>
          </ButtonGroup>
        ) : null}
      </div>
      <div className="flex justify-end md:hidden">
        <ActionsMenu quotation={quotation} actions={actions} />
      </div>
    </>
  );
}

function ActionsMenu({
  quotation,
  actions,
}: {
  quotation: QuotationDetail;
  actions: QuotationActions;
}) {
  const a = quotation.actions;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${versionLabel(quotation.number, quotation.version)}`}
          />
        }
      >
        <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuGroup>
          {a.send ? (
            <DropdownMenuItem
              disabled={quotation.sending}
              onClick={() => actions.send(quotation)}
            >
              {quotation.status === "DRAFT" ? "Send" : "Send again"}
            </DropdownMenuItem>
          ) : null}
          {a.revise ? (
            <DropdownMenuItem
              disabled={quotation.sending || actions.revising}
              onClick={() => void actions.revise(quotation)}
            >
              Revise
            </DropdownMenuItem>
          ) : null}
          {a.download ? (
            <DropdownMenuItem
              disabled={actions.viewing}
              onClick={() => void actions.view(quotation)}
            >
              View PDF
            </DropdownMenuItem>
          ) : null}
          {a.download ? (
            <DropdownMenuItem
              disabled={actions.downloading}
              onClick={() => void actions.download(quotation)}
            >
              Download PDF
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
