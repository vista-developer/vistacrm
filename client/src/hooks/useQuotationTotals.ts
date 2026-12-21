"use client";

import { useMemo, useState } from "react";
import { skipToken } from "@reduxjs/toolkit/query";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import {
  isPreviewable,
  toPreviewLine,
  type LineDraft,
} from "@/lib/quotation-draft";
import { usePreviewQuotationTotalsQuery } from "@/store/api/quotationsApi";
import type {
  PreviewQuotationTotalsRequest,
  QuotationLineTotals,
  QuotationTotals,
} from "@/types";

export type QuotationTotalsState = {
  totals: QuotationTotals | undefined;
  /** The figures of one line, by the line's key. */
  line: (key: string) => QuotationLineTotals | undefined;
  /** A new figure is being worked out; `totals` is the last one. */
  pending: boolean;
  /** The server could not work it out. Saving is still allowed. */
  failed: boolean;
  /** Some line has a figure that is not fit to ask about (empty price, bad quantity). */
  incomplete: boolean;
};

type Sent = { keys: string[]; body: PreviewQuotationTotalsRequest } | null;

/**
 * The net, VAT and total of the lines being edited, worked out by the server
 * (`POST /quotations/preview-totals`). It waits 300 ms after typing, asks only when every line is
 * fit to ask about, keeps the last figures while the next ones are worked out, and never adds
 * anything up itself. While nothing has changed since the last save, `saved` is shown and nothing
 * is asked.
 */
export function useQuotationTotals({
  currency,
  lines,
  saved,
  unchanged,
  document = "QUOTATION",
}: {
  /** Which preview route answers: proformas have their own, with the same body. */
  document?: "QUOTATION" | "PROFORMA";
  currency: string;
  lines: LineDraft[];
  /** The saved quotation's own totals, with the keys of its lines. */
  saved: { totals: QuotationTotals; keys: string[] };
  /** The lines and currency are as saved. */
  unchanged: boolean;
}): QuotationTotalsState {
  const incomplete = lines.length === 0 || !lines.every(isPreviewable);
  const live = JSON.stringify(
    !unchanged && !incomplete
      ? ({
          keys: lines.map((l) => l.key),
          body: { currency, lines: lines.map(toPreviewLine) },
        } satisfies NonNullable<Sent>)
      : null,
  );
  const debounced = useDebouncedValue(live, 300);
  const sent = useMemo<Sent>(() => JSON.parse(debounced) as Sent, [debounced]);

  const query = usePreviewQuotationTotalsQuery(
    sent ? { ...sent.body, document } : skipToken,
  );
  const { currentData, isFetching, isError } = query;

  // The last answer with the keys it was asked for, kept while the next one is worked out.
  const [settled, setSettled] = useState<{
    source: QuotationTotals;
    keys: string[];
  } | null>(null);
  if (currentData && sent && currentData !== settled?.source) {
    setSettled({ source: currentData, keys: sent.keys });
  }

  const waiting = !unchanged && !incomplete && (debounced !== live || isFetching);
  const failed = isError && !waiting && !unchanged;

  const shown = unchanged
    ? { source: saved.totals, keys: saved.keys }
    : settled;
  return {
    totals: shown?.source,
    line: (key) => {
      if (!shown) return undefined;
      const index = shown.keys.indexOf(key);
      return index >= 0 ? shown.source.lines[index] : undefined;
    },
    pending: waiting,
    failed,
    incomplete: incomplete && !unchanged,
  };
}
