"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { VAT_MODE_SUFFIX } from "@/lib/catalog";
import { formatMoneyExact } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { QuotationLine } from "@/types";

const HEAD = "h-10 text-xs font-medium text-muted-foreground";

/** The lines of a saved quotation or proforma, without inputs. Every figure is the server's. */
export function QuotationLinesReadOnly({
  lines,
  currency,
  label,
  hideHeading = false,
}: {
  lines: QuotationLine[];
  currency: string;
  /** The table's accessible name. */
  label: string;
  /** Leave out the "Lines" heading when the page around it already has one. */
  hideHeading?: boolean;
}) {
  const money = (amount: string) => formatMoneyExact(amount, currency);
  return (
      <section aria-label="Lines" className="grid gap-3">
        {hideHeading ? null : <h3 className="text-sm font-medium">Lines</h3>}
        <Table aria-label={label}>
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
            {lines.map((line) => (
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
      </section>  );
}
