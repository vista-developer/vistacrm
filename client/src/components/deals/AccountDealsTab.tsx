"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, Alert02Icon } from "@hugeicons/core-free-icons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { NotSet } from "@/components/common/DetailFields";
import { DealCatalogName } from "@/components/deals/DealCatalogName";
import { ListPagination } from "@/components/common/ListPagination";
import { MoneyValue } from "@/components/common/MoneyValue";
import { ArchiveDealDialog } from "@/components/deals/ArchiveDealDialog";
import {
  DealActionsMenu,
  hasDealAction,
} from "@/components/deals/DealActionsMenu";
import { DealFormSheet } from "@/components/deals/DealFormSheet";
import { StageBadge } from "@/components/pipelines/StageBadge";
import { ReassignDialog } from "@/components/ownership/ReassignDialog";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { useUnarchiveDeal } from "@/hooks/useUnarchiveDeal";
import { formatDay, isOverdue } from "@/lib/deals";
import { ownerSnapshot, type ReassignSnapshot } from "@/lib/ownership";
import { cn } from "@/lib/utils";
import { useListDealsQuery } from "@/store/api/dealsApi";
import type { DealListItem } from "@/types";

const PAGE_SIZE = 25;

/**
 * "Deals" tab of the company page. Mount it only while the tab is open (the tab panel does), so
 * the query runs once the tab is opened. Page state is local. The stage is changed from the
 * Deals page or the deal's own page, so the row menu has no "Change stage".
 */
export function AccountDealsTab({
  account,
}: {
  account: { id: string; name: string; archivedAt: string | null };
}) {
  const router = useRouter();
  const today = useCompanyToday();
  const [page, setPage] = useState(1);
  const { unarchive } = useUnarchiveDeal();
  const formDialog = useExitableDialog<{ dealId?: string }>();
  const archiveDialog = useExitableDialog<DealListItem>();
  const reassignDialog = useExitableDialog<ReassignSnapshot>();
  const { hide: hideReassign } = reassignDialog;
  const { hide: hideForm } = formDialog;
  const { hide: hideArchive } = archiveDialog;

  // Close dialogs when the page is hidden (kept mounted) or the tab closes.
  useEffect(
    () => () => {
      hideForm();
      hideArchive();
      hideReassign();
    },
    [hideForm, hideArchive, hideReassign],
  );

  const { data, currentData, isLoading, isFetching, isError, refetch } =
    useListDealsQuery({
      accountIds: account.id,
      sort: "-createdAt",
      page,
      limit: PAGE_SIZE,
    });

  // Archived the last row of a later page: go back to the last valid page.
  if (
    currentData &&
    currentData.items.length === 0 &&
    currentData.total > 0 &&
    !isFetching
  ) {
    const lastPage = Math.max(1, Math.ceil(currentData.total / PAGE_SIZE));
    if (lastPage !== page) setPage(lastPage);
  }

  // A failed page keeps the previous page in `data`; show the error unless this page has rows.
  const view = isError && !currentData ? undefined : data;
  const canAdd = account.archivedAt === null;
  const addButton = canAdd ? (
    <PermissionGate module="DEALS" action="create">
      <Button type="button" size="sm" onClick={() => formDialog.show({})}>
        <HugeiconsIcon
          icon={Add01Icon}
          strokeWidth={2}
          data-icon="inline-start"
        />
        Add deal
      </Button>
    </PermissionGate>
  ) : null;

  let body;
  if (isLoading) {
    body = (
      <div
        aria-busy="true"
        aria-label="Loading deals"
        className="flex flex-col gap-2"
      >
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-11 w-full" />
        ))}
      </div>
    );
  } else if (!view) {
    body = isError ? (
      <div className="flex flex-col items-start gap-3">
        <Alert variant="destructive">
          <AlertTitle>Deals could not be loaded</AlertTitle>
          <AlertDescription>Something went wrong. Try again.</AlertDescription>
        </Alert>
        <Button
          variant="secondary"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          Retry
        </Button>
      </div>
    ) : null;
  } else if (view.items.length === 0 && view.total === 0) {
    body = (
      <div className="flex flex-col items-start gap-3 rounded-xl bg-muted/40 p-6">
        <p className="text-sm text-muted-foreground">
          No deals for this company yet.
        </p>
        {addButton}
      </div>
    );
  } else {
    body = (
      <div className="flex flex-col gap-3">
        <Table aria-label={`Deals of ${account.name}`}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Deal</TableHead>
              <TableHead>Stage</TableHead>
              <TableHead className="text-end">Value</TableHead>
              <TableHead>Expected close</TableHead>
              <TableHead>Assigned to</TableHead>
              <TableHead className="w-12">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {view.items.map((deal) => {
              const overdue = isOverdue(
                deal.expectedCloseDate,
                deal.stage.type,
                Boolean(deal.archivedAt),
                today,
              );
              return (
                <TableRow key={deal.id} className="h-11">
                  <TableCell className="py-1">
                    <span className="flex items-center gap-1.5">
                      <Link
                        href={`/deals/${deal.id}`}
                        title={deal.title}
                        className="block max-w-56 truncate font-medium underline-offset-4 hover:underline"
                      >
                        {deal.title}
                      </Link>
                      {deal.archivedAt ? (
                        <Badge variant="outline">Archived</Badge>
                      ) : null}
                    </span>
                    <DealCatalogName item={deal.catalogItem} className="max-w-56" />
                  </TableCell>
                  <TableCell className="py-0">
                    <StageBadge
                      name={deal.stage.name}
                      type={deal.stage.type}
                      className="flex w-fit"
                    />
                  </TableCell>
                  <TableCell className="py-0 text-end">
                    <MoneyValue
                      amount={deal.amount}
                      currency={deal.currency}
                      interval={deal.billingInterval}
                      vatMode={deal.amount === null ? undefined : deal.vatMode}
                      empty="No value yet"
                    />
                  </TableCell>
                  <TableCell className="py-0 whitespace-nowrap">
                    {deal.expectedCloseDate ? (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1",
                          overdue && "font-medium text-destructive",
                        )}
                      >
                        {overdue ? (
                          <HugeiconsIcon
                            icon={Alert02Icon}
                            strokeWidth={2}
                            aria-hidden
                            className="size-3.5"
                          />
                        ) : null}
                        <time dateTime={deal.expectedCloseDate}>
                          {formatDay(deal.expectedCloseDate)}
                        </time>
                        {overdue ? <span>Overdue</span> : null}
                      </span>
                    ) : (
                      <NotSet />
                    )}
                  </TableCell>
                  <TableCell className="py-0">
                    <span
                      title={deal.owner.name}
                      className="block max-w-40 truncate"
                    >
                      {deal.owner.name}
                      {deal.owner.isActive ? null : " (inactive)"}
                    </span>
                  </TableCell>
                  <TableCell className="py-0">
                    {hasDealAction(deal) ? (
                      <DealActionsMenu
                        deal={deal}
                        stages={[]}
                        onEdit={(d) => formDialog.show({ dealId: d.id })}
                        onReassign={(d) =>
                          reassignDialog.show(
                            ownerSnapshot("DEALS", [
                              { id: d.id, name: d.title, owner: d.owner },
                            ]),
                          )
                        }
                        onArchive={(d) => archiveDialog.show(d)}
                        onUnarchive={(d) => void unarchive(d)}
                      />
                    ) : null}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        <ListPagination
          page={view.page}
          limit={view.limit}
          total={view.total}
          isFetching={isFetching}
          onPageChange={setPage}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {view && view.total > 0 ? (
        <div className="flex justify-end">{addButton}</div>
      ) : null}
      {body}
      <DealFormSheet
        open={formDialog.open}
        session={formDialog.session}
        openedAt={formDialog.openedAt}
        dealId={formDialog.value?.dealId}
        defaultAccount={{ id: account.id, name: account.name, domain: null }}
        onClose={formDialog.hide}
        onExited={formDialog.clear}
        onCreated={(created) => router.push(`/deals/${created.id}`)}
      />
      <ReassignDialog dialog={reassignDialog} />
      <ArchiveDealDialog
        open={archiveDialog.open}
        deal={archiveDialog.value}
        onClose={archiveDialog.hide}
        onExited={archiveDialog.clear}
      />
    </div>
  );
}
