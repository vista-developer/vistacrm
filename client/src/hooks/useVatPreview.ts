"use client";

import { useMemo, useState } from "react";
import { skipToken } from "@reduxjs/toolkit/query";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { AMOUNT_PATTERN } from "@/lib/deals";
import {
  useCatalogOptionsQuery,
  usePreviewCatalogVatQuery,
} from "@/store/api/catalogApi";
import { usePreviewDealVatQuery } from "@/store/api/dealsApi";
import type { VatMode, VatSplit, VatSplitResult } from "@/types";

export type VatPreviewLine = {
  /** Names the line in `get` (for example the billing interval). */
  key: string;
  /** Text as typed. */
  amount: string;
  vatMode: VatMode;
  /** A saved, unchanged price: its own split is used and nothing is requested. */
  saved?: { currency: string; amount: string; vatMode: VatMode; split: VatSplit };
};

export type VatPreviewState = {
  split: VatSplit | undefined;
  /** A new figure is being worked out; `split` is the last one. */
  pending: boolean;
  /** The server could not work it out. */
  failed: boolean;
};

type Sent = {
  currency: string;
  lines: { key: string; amount: string; vatMode: VatMode }[];
};

const EMPTY_SENT: Sent = { currency: "", lines: [] };

/**
 * The net, VAT and total of what is typed, worked out by the server (`/catalog/vat-split` for
 * `mode: "catalog"`, `/deals/vat-split` for `"deal"`, which uses the first line only). It waits
 * 300 ms after typing, skips empty amounts and amounts the server would refuse, and never
 * works anything out itself.
 */
export function useVatPreview({
  mode,
  currency,
  lines,
}: {
  mode: "catalog" | "deal";
  currency: string;
  lines: VatPreviewLine[];
}): { rate: string | null; get: (key: string) => VatPreviewState } {
  const isValid = (line: VatPreviewLine) =>
    currency !== "" && AMOUNT_PATTERN.test(line.amount.trim());
  const isSaved = (line: VatPreviewLine) =>
    line.saved !== undefined &&
    line.saved.currency === currency &&
    line.saved.amount === line.amount.trim() &&
    line.saved.vatMode === line.vatMode;

  const toSend = lines
    .filter((line) => isValid(line) && !isSaved(line))
    .slice(0, mode === "deal" ? 1 : 4)
    .map(({ key, amount, vatMode }) => ({
      key,
      amount: amount.trim(),
      vatMode,
    }));
  const live = JSON.stringify({ currency, lines: toSend } satisfies Sent);
  const debounced = useDebouncedValue(live, 300);
  const sent = useMemo<Sent>(
    () => (debounced ? (JSON.parse(debounced) as Sent) : EMPTY_SENT),
    [debounced],
  );
  const ready = sent.currency !== "" && sent.lines.length > 0;

  const catalogQuery = usePreviewCatalogVatQuery(
    ready && mode === "catalog"
      ? {
          currency: sent.currency,
          lines: sent.lines.map(({ amount, vatMode }) => ({ amount, vatMode })),
        }
      : skipToken,
  );
  const dealQuery = usePreviewDealVatQuery(
    ready && mode === "deal"
      ? {
          currency: sent.currency,
          amount: sent.lines[0].amount,
          vatMode: sent.lines[0].vatMode,
        }
      : skipToken,
  );
  const options = useCatalogOptionsQuery(mode === "catalog" ? undefined : skipToken);
  const query = mode === "deal" ? dealQuery : catalogQuery;
  const { currentData, isFetching, isError } = query;

  // The splits of the last answer, kept while the next one is being worked out.
  const [settled, setSettled] = useState<{
    source: VatSplitResult;
    splits: Record<string, VatSplit>;
  } | null>(null);
  if (currentData && currentData !== settled?.source) {
    const splits: Record<string, VatSplit> = {};
    sent.lines.forEach((line, index) => {
      const split = currentData.lines[index];
      if (split) splits[line.key] = split;
    });
    setSettled({ source: currentData, splits });
  }

  const waiting = debounced !== live || isFetching;
  const failed = isError && !waiting;

  return {
    rate: settled?.source.vatRate ?? options.data?.vatRate ?? null,
    get(key) {
      const line = lines.find((l) => l.key === key);
      if (!line || !isValid(line)) {
        return { split: undefined, pending: false, failed: false };
      }
      if (isSaved(line) && line.saved) {
        return { split: line.saved.split, pending: false, failed: false };
      }
      if (failed) return { split: undefined, pending: false, failed: true };
      return { split: settled?.splits[key], pending: waiting, failed: false };
    },
  };
}
