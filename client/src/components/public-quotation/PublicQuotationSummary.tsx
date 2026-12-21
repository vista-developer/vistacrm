import { formatMoneyExact, formatRate } from "@/lib/money";
import { periodWords } from "@/lib/public-quotation";
import type { PublicQuotationShown } from "@/types";

export type ShownQuotation = PublicQuotationShown;

/**
 * The items and the total, in plain words, so the client can decide without opening the full
 * document. Amounts are the server's strings; nothing is added up here.
 */
export function PublicQuotationSummary({ quotation }: { quotation: ShownQuotation }) {
  const money = (amount: string) => formatMoneyExact(amount, quotation.currency);
  const period = periodWords(quotation.billingInterval);
  return (
    <section
      aria-labelledby="summary-heading"
      className="grid gap-5 rounded-2xl bg-card p-5 text-card-foreground ring-1 ring-foreground/10 sm:p-6"
    >
      <h2 id="summary-heading" className="text-lg font-semibold">
        Summary
      </h2>
      <ul aria-label="Items" className="grid gap-4">
        {quotation.lines.map((line, index) => (
          <li key={index} className="flex items-start justify-between gap-4">
            <div className="grid min-w-0 gap-0.5">
              <p className="font-medium wrap-anywhere">{line.name}</p>
              {line.description ? (
                <p className="text-sm whitespace-pre-line text-muted-foreground wrap-anywhere">
                  {line.description}
                </p>
              ) : null}
              {Number(line.quantity) !== 1 ? (
                <p className="text-sm text-muted-foreground tabular-nums">
                  Quantity {Number(line.quantity)}
                </p>
              ) : null}
            </div>
            <p className="shrink-0 text-end font-medium tabular-nums">
              {money(line.total)}
            </p>
          </li>
        ))}
      </ul>
      <dl className="grid gap-2 rounded-xl bg-muted/60 p-4 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Subtotal</dt>
          <dd className="tabular-nums">{money(quotation.subtotal)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">
            VAT ({formatRate(quotation.vatRate)}%)
          </dt>
          <dd className="tabular-nums">{money(quotation.vatAmount)}</dd>
        </div>
        <div className="mt-1 flex items-baseline justify-between gap-4">
          <dt className="text-base font-semibold">Total</dt>
          <dd className="text-end">
            <span className="text-2xl font-semibold tabular-nums">
              {money(quotation.total)}
            </span>
            {period ? (
              <span className="block text-xs text-muted-foreground">{period}</span>
            ) : null}
          </dd>
        </div>
      </dl>
    </section>
  );
}
