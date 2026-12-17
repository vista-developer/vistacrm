"use client";

import { useEffect, useRef, useState } from "react";
import { useBoardMoves, type BoardMove } from "@/hooks/useBoardMoves";
import { observeLeadUndo } from "@/hooks/useChangeLeadStatus";
import { useListLeadsQuery } from "@/store/api/leadsApi";
import type {
  LeadListItem,
  LeadSort,
  LeadStatus,
  ListLeadsParams,
} from "@/types";

/** Left to right. */
export const LEAD_BOARD_STATUSES: readonly LeadStatus[] = [
  "NEW",
  "ATC",
  "CONTACTED",
  "QUALIFIED",
  "UNQUALIFIED",
  "JUNK",
  "CONVERTED",
];

export const BOARD_FIRST_LIMIT = 25;
/** The most one request returns. */
export const BOARD_MAX_LIMIT = 100;
type BoardFilters = Omit<ListLeadsParams, "page" | "limit" | "statuses">;

type Move = BoardMove<LeadListItem, LeadStatus>;

export type BoardColumnState = {
  status: LeadStatus;
  shown: boolean;
  /** What to draw: the loaded leads with the pending moves applied. */
  items: LeadListItem[];
  /** The total with the pending moves applied. */
  total: number | undefined;
  isLoading: boolean;
  /** Failed with nothing to show. */
  isError: boolean;
  /** Failed while showing earlier results (for example "Show more"). */
  isStale: boolean;
  isFetching: boolean;
  /** More leads exist than are loaded. */
  hasMore: boolean;
  /** The limit is the API maximum, so more can only be reached by narrowing down. */
  atMax: boolean;
  loadedCount: number;
  showMore: () => void;
  retry: () => void;
};

function compareFor(sort: LeadSort, a: LeadListItem, b: LeadListItem): number {
  const key = sort.replace(/^-/, "");
  const sign = sort.startsWith("-") ? -1 : 1;
  if (key === "nextFollowUpAt") {
    // Leads with nothing planned come last, in both directions.
    const x = a.nextFollowUpAt;
    const y = b.nextFollowUpAt;
    if (!x || !y) return x ? -1 : y ? 1 : 0;
    return sign * x.localeCompare(y);
  }
  const result =
    key === "name"
      ? a.name.localeCompare(b.name)
      : key === "createdAt"
        ? a.createdAt.localeCompare(b.createdAt)
        : a.updatedAt.localeCompare(b.updatedAt);
  return sign * result;
}

/**
 * Data of the leads board: one query per status column (the list endpoint with `statuses=<one>`),
 * a per column "show more", and the cards that were just moved.
 *
 * A move is held in state, started before the save, and drawn until each affected column has been
 * fetched after the save (or already shows the result). The card is hidden from every other
 * column, so a stale list cannot bring it back. The header counts follow it. A failed or cancelled
 * move is dropped at once; a saved one when the lists caught up, when no column is fetching any
 * more after `CATCH_UP_MIN_MS`, or after `CATCH_UP_MAX_MS`; all of them when the page is hidden.
 * A finished move is removed from state for good.
 *
 * Undo is a move of its own: while the board is mounted, `observeLeadUndo` starts the reverse move
 * the moment Undo is pressed. Without a board, Undo just saves.
 */
export function useLeadBoard({
  enabled,
  filters,
  shown,
}: {
  /** False in list view: no column query runs. */
  enabled: boolean;
  /** Search, source, owner, tag, archived and sort. Changing them resets "show more". */
  filters: BoardFilters;
  /** Columns on the board, in order. */
  shown: readonly LeadStatus[];
}) {
  const sort = filters.sort ?? "-createdAt";
  const filterKey = JSON.stringify(filters);
  const [limitState, setLimitState] = useState<{
    key: string;
    limits: Partial<Record<LeadStatus, number>>;
  }>({ key: filterKey, limits: {} });
  const limits = limitState.key === filterKey ? limitState.limits : null;
  const limitOf = (s: LeadStatus) => limits?.[s] ?? BOARD_FIRST_LIMIT;
  const runs = (s: LeadStatus) => enabled && shown.includes(s);
  const argsOf = (s: LeadStatus): ListLeadsParams => ({
    ...filters,
    statuses: s,
    page: 1,
    limit: limitOf(s),
  });

  // One call per status, always in the same order.
  const queries = {
    NEW: useListLeadsQuery(argsOf("NEW"), { skip: !runs("NEW") }),
    ATC: useListLeadsQuery(argsOf("ATC"), { skip: !runs("ATC") }),
    CONTACTED: useListLeadsQuery(argsOf("CONTACTED"), {
      skip: !runs("CONTACTED"),
    }),
    QUALIFIED: useListLeadsQuery(argsOf("QUALIFIED"), {
      skip: !runs("QUALIFIED"),
    }),
    UNQUALIFIED: useListLeadsQuery(argsOf("UNQUALIFIED"), {
      skip: !runs("UNQUALIFIED"),
    }),
    JUNK: useListLeadsQuery(argsOf("JUNK"), { skip: !runs("JUNK") }),
    CONVERTED: useListLeadsQuery(argsOf("CONVERTED"), {
      skip: !runs("CONVERTED"),
    }),
  } satisfies Record<LeadStatus, unknown>;

  // The filters each column's `data` was last loaded for. RTK keeps the previous result as `data`
  // while new arguments load or fail; after a failure it must not pass for the new filters.
  const [loadedKeys, setLoadedKeys] = useState<
    Partial<Record<LeadStatus, string>>
  >({});
  const staleKeys = LEAD_BOARD_STATUSES.filter(
    (s) => queries[s].currentData !== undefined && loadedKeys[s] !== filterKey,
  );
  if (staleKeys.length > 0) {
    setLoadedKeys((prev) => ({
      ...prev,
      ...Object.fromEntries(staleKeys.map((s) => [s, filterKey])),
    }));
  }
  /** The column's result, unless it is the previous filters' result and the new request failed. */
  const dataOf = (s: LeadStatus) => {
    const q = queries[s];
    if (!q.isError || q.currentData !== undefined) return q.data;
    return loadedKeys[s] === filterKey ? q.data : undefined;
  };

  const rawOf = (s: LeadStatus): LeadListItem[] | undefined =>
    runs(s) ? dataOf(s)?.items : undefined;

  // Has column `s` been fetched since the save of `m`? Then it shows the server's answer.
  // Only a request that STARTED after the server answered the save can show it; one that
  // started earlier may carry old data even if it finished later. The invalidation refetch is
  // dispatched after the mutation's own fulfilled time (also with delayed invalidation, and a
  // request in flight at that moment is fetched again once it settles), so it always qualifies.
  const fresh = (s: LeadStatus, m: Move) => {
    const q = queries[s];
    return (
      m.savedAt !== undefined &&
      q.startedTimeStamp !== undefined &&
      q.startedTimeStamp >= m.savedAt &&
      (q.fulfilledTimeStamp ?? 0) >= q.startedTimeStamp
    );
  };

  // A saved move is over once the lists show it: the new column was fetched after the save, and
  // so was every other column that still lists the lead. Old data never ends a move.
  const isDone = (m: Move) =>
    LEAD_BOARD_STATUSES.every((s) => {
      const raw = rawOf(s);
      if (!raw) return true;
      if (fresh(s, m)) return true;
      return s !== m.to && !raw.some((i) => i.id === m.id);
    });

  const visible = LEAD_BOARD_STATUSES.filter((s) => runs(s));
  const isFetching = visible.some((s) => queries[s].isFetching);

  const { activeMoves, begin, saved, discard, cancelUnsaved, isMoving } =
    useBoardMoves<LeadListItem, LeadStatus>({ isDone, fetching: isFetching });

  // The cards drawn by the latest render, for the Undo observer.
  const latestItems = useRef<Record<LeadStatus, LeadListItem[]>>({
    NEW: [],
    ATC: [],
    CONTACTED: [],
    QUALIFIED: [],
    UNQUALIFIED: [],
    JUNK: [],
    CONVERTED: [],
  });

  const columns = {} as Record<LeadStatus, BoardColumnState>;
  for (const status of LEAD_BOARD_STATUSES) {
    const query = queries[status];
    const data = dataOf(status);
    const loaded: LeadListItem[] = data?.items ?? [];
    let items = loaded.filter((i) => i.status === status);
    let total = data?.total;
    if (data) {
      for (const move of activeMoves) {
        if (fresh(status, move)) continue;
        const listed = loaded.some((i) => i.id === move.id);
        if (move.to !== status) {
          if (listed) {
            items = items.filter((i) => i.id !== move.id);
            if (total !== undefined) total = Math.max(0, total - 1);
          }
        } else if (
          !loaded.some((i) => i.id === move.id && i.status === status)
        ) {
          const card: LeadListItem = {
            ...move.card,
            status,
            updatedAt: move.updatedAt,
          };
          const at = items.findIndex((i) => compareFor(sort, card, i) < 0);
          items = [...items];
          items.splice(at === -1 ? items.length : at, 0, card);
          // A stale list that still has the lead (with its old status) already counts it.
          if (!listed && total !== undefined) total += 1;
        }
      }
    }
    const limit = limitOf(status);
    columns[status] = {
      status,
      shown: runs(status),
      items,
      total,
      isLoading: runs(status) && query.isLoading,
      isError: runs(status) && query.isError && !data,
      isStale: runs(status) && query.isError && Boolean(data),
      isFetching: runs(status) && query.isFetching,
      hasMore: data !== undefined && loaded.length < data.total,
      atMax: limit >= BOARD_MAX_LIMIT,
      loadedCount: loaded.length,
      showMore: () =>
        setLimitState((prev) => {
          const current = prev.key === filterKey ? prev.limits : {};
          const next = Math.min(
            (current[status] ?? BOARD_FIRST_LIMIT) * 2,
            BOARD_MAX_LIMIT,
          );
          return { key: filterKey, limits: { ...current, [status]: next } };
        }),
      retry: () => void query.refetch(),
    };
  }

  useEffect(() => {
    latestItems.current = {
      NEW: columns.NEW.items,
      ATC: columns.ATC.items,
      CONTACTED: columns.CONTACTED.items,
      QUALIFIED: columns.QUALIFIED.items,
      UNQUALIFIED: columns.UNQUALIFIED.items,
      JUNK: columns.JUNK.items,
      CONVERTED: columns.CONVERTED.items,
    };
  });

  // Undo is a move of its own: the card goes back at once and is saved or discarded by the result.
  useEffect(() => {
    if (!enabled) return;
    return observeLeadUndo((subject, to) => {
      const lead = LEAD_BOARD_STATUSES.flatMap(
        (s) => latestItems.current[s],
      ).find((i) => i.id === subject.id);
      if (!lead || lead.status === to) return undefined;
      const token = begin(lead, to);
      return {
        saved: (updatedAt, savedAt) => saved(token, updatedAt, savedAt),
        failed: () => discard(token),
      };
    });
  }, [enabled, begin, saved, discard]);

  const totals = visible.map((s) => columns[s].total);
  const total = totals.some((t) => t === undefined)
    ? undefined
    : totals.reduce<number>((sum, t) => sum + (t ?? 0), 0);

  return {
    columns,
    visible,
    total,
    rows: visible.flatMap((s) => columns[s].items),
    isFetching,
    refetchAll: () => visible.forEach((s) => void queries[s].refetch()),
    begin,
    saved,
    discard,
    cancelUnsaved,
    isMoving,
  };
}

export type LeadBoardData = ReturnType<typeof useLeadBoard>;
