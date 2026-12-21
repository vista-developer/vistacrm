"use client";

import Link from "next/link";
import { MoneyValue } from "@/components/common/MoneyValue";
import { CreateProformaButton } from "@/components/proformas/CreateProformaButton";
import { ProformaStatusBadge } from "@/components/proformas/ProformaStatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { useInstantDay } from "@/hooks/useInstantDay";
import { formatDay } from "@/lib/deals";
import { proformaFor } from "@/lib/proformas";
import { useListDealProformasQuery } from "@/store/api/proformasApi";
import type { DealDetail } from "@/types";

/**
 * The deal's Proformas tab: every proforma of the deal, newest first, and Create proforma. Mount it
 * only while the tab is open (the tab panel does), so the query runs once the tab is opened. The
 * server says whether a proforma can be made and, if not, why.
 */
export function DealProformasTab({ deal }: { deal: DealDetail }) {
  const dayOf = useInstantDay();
  const { data, isLoading, isFetching, isError, refetch } =
    useListDealProformasQuery(deal.id, { refetchOnMountOrArgChange: true });

  if (isLoading) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading proformas"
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
          <AlertTitle>Proformas could not be loaded</AlertTitle>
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

  const { create } = data;
  const createControl = create.allowed ? (
    <CreateProformaButton dealId={deal.id} variant="default" />
  ) : create.reason ? (
    <p className="text-sm text-muted-foreground">{create.reason}</p>
  ) : null;

  if (data.items.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-xl bg-muted/40 p-6">
        <p className="text-sm text-muted-foreground">No proforma yet.</p>
        {createControl}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {isError ? (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center gap-3">
            Proformas could not be refreshed. The list may be out of date.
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
      {createControl ? (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {createControl}
        </div>
      ) : null}
      <Table aria-label={`Proformas of ${deal.title}`}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Number</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>For</TableHead>
            <TableHead className="text-end">Total</TableHead>
            <TableHead className="max-sm:hidden">Due</TableHead>
            <TableHead className="max-sm:hidden">Sent</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.items.map((proforma) => (
            <TableRow key={proforma.id} className="h-12">
              <TableCell className="py-0">
                <Link
                  href={`/proformas/${proforma.id}?from=deal`}
                  className="font-medium whitespace-nowrap tabular-nums underline-offset-4 hover:underline"
                >
                  {proforma.number}
                </Link>
              </TableCell>
              <TableCell className="py-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <ProformaStatusBadge
                    state={proforma.state}
                    testMode={proforma.testMode}
                  />
                </div>
              </TableCell>
              <TableCell className="py-0 whitespace-nowrap">
                {proformaFor(proforma)}
              </TableCell>
              <TableCell className="py-0 text-end">
                <MoneyValue
                  amount={proforma.total}
                  currency={proforma.currency}
                  interval="ONE_TIME"
                />
              </TableCell>
              <TableCell className="py-0 whitespace-nowrap max-sm:hidden">
                <time dateTime={proforma.dueOn}>{formatDay(proforma.dueOn)}</time>
              </TableCell>
              <TableCell className="py-0 whitespace-nowrap max-sm:hidden">
                {proforma.sentAt ? (
                  <time dateTime={proforma.sentAt}>{dayOf(proforma.sentAt)}</time>
                ) : (
                  <span className="text-muted-foreground">Not sent</span>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
