"use client";

import { Detail, DetailList } from "@/components/common/DetailFields";
import { RichBlocksView } from "@/components/documents/RichBlocksView";
import { QuotationLinesReadOnly } from "@/components/quotations/QuotationLinesReadOnly";
import { QuotationTotals } from "@/components/quotations/QuotationTotals";
import { useInstantDay } from "@/hooks/useInstantDay";
import { FREQUENCY_LABEL } from "@/lib/catalog";
import { formatDay } from "@/lib/deals";
import { sameVatMode, totalsFromServer } from "@/lib/quotation-draft";
import type { QuotationDetail, TemplateBlock } from "@/types";

/**
 * The quotation as it was saved or sent: the same layout as the editor without inputs, then a
 * small Status list (who created, sent, decided it, and when). Every figure is the server's.
 */
export function QuotationReadOnly({ quotation }: { quotation: QuotationDetail }) {
  const dayOf = useInstantDay();
  const doc = quotation.document;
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

      <QuotationLinesReadOnly
        lines={quotation.items}
        currency={quotation.currency}
        label="Quotation lines"
      />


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
