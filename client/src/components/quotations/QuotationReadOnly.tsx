"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { Detail, DetailList } from "@/components/common/DetailFields";
import { RichBlocksView } from "@/components/documents/RichBlocksView";
import { QuotationTotals } from "@/components/quotations/QuotationTotals";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useInstantDay } from "@/hooks/useInstantDay";
import { FREQUENCY_LABEL, VAT_MODE_SUFFIX } from "@/lib/catalog";
import { formatDay } from "@/lib/deals";
import { formatMoneyExact } from "@/lib/money";
import { sameVatMode, totalsFromServer } from "@/lib/quotation-draft";
import { cn } from "@/lib/utils";
import type { QuotationDetail, TemplateBlock } from "@/types";

const HEAD = "h-10 text-xs font-medium text-muted-foreground";

/**
 * The quotation as it was saved or sent: the same layout as the editor without inputs, then a
 * small Status list (who created, sent, decided it, and when). Every figure is the server's.
 */
export function QuotationReadOnly({ quotation }: { quotation: QuotationDetail }) {
  const dayOf = useInstantDay();
  const doc = quotation.document;
  const money = (amount: string) => formatMoneyExact(amount, quotation.currency);
  const status: { label: string; value: string }[] = [
    {
      label: "Created by",
      value: `${quotation.createdBy.name}, ${dayOf(quotation.createdAt)}`,
    },
  ];
  if (quotation.sentAt && quotation.sentBy) {
    status.push({
      label: "Sent",
      value: `${quotation.sentBy.name}, ${dayOf(quotation.sentAt)}, ${
        quotation.sentByEmail ? "by email" : "marked as sent"
      }`,
    });
  }
  if (quotation.decidedAt && (quotation.decidedVia === "ONLINE" || quotation.decidedBy)) {
    status.push({
      label: quotation.status === "ACCEPTED" ? "Accepted" : "Rejected",
      // The client has no user: an online acceptance names the channel, not a person.
      value:
        quotation.decidedVia === "ONLINE" || !quotation.decidedBy
          ? `Online by the client, ${dayOf(quotation.decidedAt)}`
          : `${quotation.decidedBy.name}, ${dayOf(quotation.decidedAt)}`,
    });
    if (quotation.decisionNote) {
      status.push({ label: "Note", value: quotation.decisionNote });
    }
  }
  if (quotation.expiredAt) {
    status.push({ label: "Expired", value: dayOf(quotation.expiredAt) });
  }
  if (quotation.supersededAt) {
    status.push({ label: "Replaced", value: dayOf(quotation.supersededAt) });
  }

  return (
    <div className="grid min-w-0 gap-8">
      <DetailList title="Details">
        <Detail label="Currency">{quotation.currency}</Detail>
        <Detail label="Billing period">
          {FREQUENCY_LABEL[quotation.billingInterval]}
        </Detail>
        <Detail label="Valid until">
          <time dateTime={quotation.validUntil}>
            {formatDay(quotation.validUntil)}
          </time>
        </Detail>
        <Detail label="Attention">{quotation.attentionName}</Detail>
        {doc ? (
          <>
            <Detail label="Template">
              {doc.template.name}
              {doc.template.archived ? " (archived)" : ""}
            </Detail>
            <Detail label="Service title">{doc.serviceTitle}</Detail>
            <Detail label="Contract period">{doc.contractPeriod}</Detail>
          </>
        ) : null}
      </DetailList>

      <section aria-label="Lines" className="grid gap-3">
        <h3 className="text-sm font-medium">Lines</h3>
        <Table aria-label="Quotation lines">
          <TableHeader>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableHead className={HEAD}>Item</TableHead>
              <TableHead className={cn(HEAD, "text-end")}>Qty</TableHead>
              <TableHead className={cn(HEAD, "text-end")}>Unit price</TableHead>
              <TableHead className={cn(HEAD, "text-end")}>Discount</TableHead>
              <TableHead className={cn(HEAD, "text-end")}>Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {quotation.items.map((line) => (
              <TableRow
                key={line.id}
                className="border-border/60 align-top hover:bg-muted/40"
              >
                <TableCell className="py-3 whitespace-normal">
                  <p className="text-sm font-medium break-words">
                    {line.name}
                    {line.kind !== "CUSTOM" ? (
                      <span className="ms-2 text-xs font-normal text-muted-foreground">
                        {line.kind === "PACKAGE" ? "Package" : "Service"}
                        {line.catalogArchived ? " (archived)" : ""}
                      </span>
                    ) : null}
                  </p>
                  {line.description ? (
                    <p className="mt-0.5 text-xs whitespace-pre-line text-muted-foreground">
                      {line.description}
                    </p>
                  ) : null}
                  {line.includes && line.includes.length > 0 ? (
                    <ul
                      aria-label={`Included in ${line.name}`}
                      className="mt-1.5 grid gap-0.5 text-xs text-muted-foreground"
                    >
                      {line.includes.map((entry, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <HugeiconsIcon
                            icon={entry.included ? Tick02Icon : Cancel01Icon}
                            strokeWidth={2}
                            aria-hidden
                            className="mt-0.5 size-3 shrink-0"
                          />
                          <span>
                            <span className="sr-only">
                              {entry.included ? "Included: " : "Not included: "}
                            </span>
                            {entry.name}
                            {entry.note ? ` (${entry.note})` : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </TableCell>
                <TableCell className="py-3 text-end tabular-nums">
                  {line.quantity}
                </TableCell>
                <TableCell className="py-3 text-end whitespace-nowrap tabular-nums">
                  {money(line.unitPrice)}
                  <span className="block text-xs text-muted-foreground">
                    {VAT_MODE_SUFFIX[line.vatMode]}
                  </span>
                </TableCell>
                <TableCell className="py-3 text-end whitespace-nowrap tabular-nums">
                  {/[1-9]/.test(line.discount) ? (
                    money(line.discount)
                  ) : (
                    <span className="text-muted-foreground">None</span>
                  )}
                </TableCell>
                <TableCell className="py-3 text-end whitespace-nowrap tabular-nums">
                  <span className="font-medium">{money(line.totals.total)}</span>
                  <span className="block text-xs text-muted-foreground">
                    Net {money(line.totals.net)} · VAT {money(line.totals.vat)}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid content-start gap-6">
          {doc ? (
            <>
              <TextBlocks title="Introduction" blocks={doc.intro} />
              <TextBlocks title="Scope" blocks={doc.scope} />
              <TextBlocks title="Terms" blocks={doc.terms} emptyText="No terms" />
            </>
          ) : (
            <section aria-label="Terms" className="grid content-start gap-1.5">
              <h3 className="text-sm font-medium">Terms</h3>
              {quotation.terms ? (
                <p className="text-sm whitespace-pre-line">{quotation.terms}</p>
              ) : (
                <p className="text-sm text-muted-foreground">No terms</p>
              )}
            </section>
          )}
        </div>
        <QuotationTotals
          totals={totalsFromServer(quotation)}
          currency={quotation.currency}
          interval={quotation.billingInterval}
          showDiscounts={sameVatMode(quotation.items)}
        />
      </div>

      <section aria-label="Status" className="grid gap-3">
        <h3 className="text-sm font-medium">Status</h3>
        <dl className="grid gap-3 sm:grid-cols-2">
          {status.map((row) => (
            <Detail key={row.label} label={row.label}>
              <span className="break-words whitespace-pre-line">{row.value}</span>
            </Detail>
          ))}
        </dl>
      </section>
    </div>
  );
}

/** One text of the snapshot, as it was saved or sent. Nothing shows for a section the template left out. */
function TextBlocks({
  title,
  blocks,
  emptyText,
}: {
  title: string;
  blocks: TemplateBlock[] | null;
  emptyText?: string;
}) {
  if (blocks === null) return null;
  if (blocks.length === 0 && !emptyText) return null;
  return (
    <section aria-label={title} className="grid content-start gap-1.5">
      <h3 className="text-sm font-medium">{title}</h3>
      {blocks.length > 0 ? (
        <RichBlocksView blocks={blocks} />
      ) : (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      )}
    </section>
  );
}
