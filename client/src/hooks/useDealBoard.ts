"use client";

import { useEffect, useRef, useState } from "react";
import { useBoardMoves, type BoardMove } from "@/hooks/useBoardMoves";
import { observeDealUndo } from "@/hooks/useMoveDealStage";
import { DEAL_BOARD_LIMITS } from "@/lib/constants";
import { useGetDealBoardQuery } from "@/store/api/dealsApi";
import { useListStageOptionsQuery } from "@/store/api/pipelinesApi";
import type {
  DealBoardParams,
  DealListItem,
  DealSort,
  StageRef,
} from "@/types";

type BoardFilters = Omit<DealBoardParams, "limit">;
type Move = BoardMove<DealListItem, string>;

export type DealColumnState = {
  stage: StageRef;
  /** What to draw: the loaded deals with the pending moves applied. */
  items: DealListItem[];
  /** The total with the pending moves applied. */
  total: number | undefined;
  /** More deals exist than are loaded. */
  hasMore: boolean;
  /** The limit is the API maximum, so more can only be reached by narrowing down. */
  atMax: boolean;
};

function compareFor(sort: DealSort, a: DealListItem, b: DealListItem): number {
  const key = sort.replace(/^-/, "");
  const sign = sort.startsWith("-") ? -1 : 1;
  if (key === "title") return sign * a.title.localeCompare(b.title);
  if (key === "expectedCloseDate") {
    // A deal with no date goes last, either way round.
    if (a.expectedCloseDate === b.expectedCloseDate) return 0;
    if (a.expectedCloseDate === null) return 1;
    if (b.expectedCloseDate === null) return -1;
    return sign * a.expectedCloseDate.localeCompare(b.expectedCloseDate);
  }
  const field = key === "createdAt" ? "createdAt" : "updatedAt";
  return sign * a[field].localeCompare(b[field]);
}

/**
 * Data of the deals board: one query for every column (`GET /deals/board`), a "show more" that
 * raises the limit of the whole board, and the cards that were just moved.
 *
 * The move state lives in `useBoardMoves`. A move is held in state, started before the save, and
 * drawn until the board query has been fetched by a request that STARTED at or after the save's
 * own fulfilled time and has fulfilled. The card is hidden from every other column, so a stale
 * answer cannot bring it back. Counts follow it.
 *
 * Undo is a move of its own: while the board is mounted, `observeDealUndo` starts the reverse
 * move the moment Undo is pressed. Without a board, Undo just saves.
 */
export function useDealBoard({
  enabled,
  filters,
}: {
  /** False in list view: no query runs. */
  enabled: boolean;
  /** Search, stages, people, company, tag, archived and sort. Changing them resets "show more". */
  filters: BoardFilters;
}) {
  const sort = filters.sort ?? "-createdAt";
  const filterKey = JSON.stringify(filters);
  const [limitState, setLimitState] = useState<{ key: string; limit: number }>({
    key: filterKey,
    limit: DEAL_BOARD_LIMITS[0],
  });
  const limit =
    limitState.key === filterKey ? limitState.limit : DEAL_BOARD_LIMITS[0];
  const atMax = limit >= DEAL_BOARD_LIMITS[DEAL_BOARD_LIMITS.length - 1];

  const query = useGetDealBoardQuery(
    { ...filters, limit },
    { skip: !enabled },
  );
  // Names for the loading skeleton, before the first board arrives.
  const stageOptions = useListStageOptionsQuery(undefined, { skip: !enabled });

  // The filters the query's `data` was last loaded for. RTK keeps the previous result as `data`
  // while new arguments load or fail; after a failure it must not pass for the new filters.
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  if (query.currentData !== undefined && loadedKey !== filterKey) {
    setLoadedKey(filterKey);
  }
  const data =
    !query.isError || query.currentData !== undefined
      ? query.data
      : loadedKey === filterKey
        ? query.data
        : undefined;
  const raw = enabled ? data : undefined;

  // Has the board been fetched since the save of `m`? Then it shows the server's answer. Only a
  // request that STARTED after the server answered the save can show it; one that started earlier
  // may carry old data even if it finished later.
  const fresh = (m: Move) =>
    m.savedAt !== undefined &&
    query.startedTimeStamp !== undefined &&
    query.startedTimeStamp >= m.savedAt &&
    (query.fulfilledTimeStamp ?? 0) >= query.startedTimeStamp;

  // Nothing loaded: nothing to wait for. Otherwise only a fresh answer ends a saved move.
  const isDone = (m: Move) => !raw || fresh(m);

  const isFetching = enabled && query.isFetching;
  const { activeMoves, begin, saved, discard, cancelUnsaved, isMoving } =
    useBoardMoves<DealListItem, string>({ isDone, fetching: isFetching });

  const columns: DealColumnState[] = (raw?.columns ?? []).map((column) => {
    const { stage } = column;
    let items = column.items.filter((i) => i.stage.id === stage.id);
    let total: number | undefined = column.total;
    for (const move of activeMoves) {
      if (fresh(move)) continue;
      const listed = column.items.some((i) => i.id === move.id);
      if (move.to !== stage.id) {
        if (listed) {
          items = items.filter((i) => i.id !== move.id);
          total = Math.max(0, total - 1);
        }
      } else if (
        !column.items.some((i) => i.id === move.id && i.stage.id === stage.id)
      ) {
        const open = stage.type === "OPEN";
        const card: DealListItem = {
          ...move.card,
          stage,
          updatedAt: move.updatedAt,
          // Reopened: the reason is gone. Lost: the reason arrives with the save.
          lostReason: open ? null : move.card.lostReason,
          lostNote: open ? null : move.card.lostNote,
          closedAt: open ? null : move.card.closedAt,
        };
        const at = items.findIndex((i) => compareFor(sort, card, i) < 0);
        items = [...items];
        items.splice(at === -1 ? items.length : at, 0, card);
        // A stale answer that still has the deal (in its old stage) already counts it.
        if (!listed) total += 1;
      }
    }
    return {
      stage,
      items,
      total,
      hasMore: column.items.length < column.total,
      atMax,
    };
  });

  // The cards drawn by the latest render, for the Undo observer.
  const latestCards = useRef(new Map<string, DealListItem>());
  useEffect(() => {
    latestCards.current = new Map(
      columns.flatMap((c) => c.items).map((i) => [i.id, i]),
    );
  });

  // Undo is a move of its own: the card goes back at once and is saved or discarded by the result.
  useEffect(() => {
    if (!enabled) return;
    return observeDealUndo((subject, toStageId) => {
      const card = latestCards.current.get(subject.id);
      if (!card || card.stage.id === toStageId) return undefined;
      const token = begin(card, toStageId);
      return {
        saved: (updatedAt, savedAt) => saved(token, updatedAt, savedAt),
        failed: () => discard(token),
      };
    });
  }, [enabled, begin, saved, discard]);

  const totals = columns.map((c) => c.total);
  const total =
    raw && totals.every((t) => t !== undefined)
      ? totals.reduce<number>((sum, t) => sum + (t ?? 0), 0)
      : undefined;

  return {
    columns,
    /** Stages to draw while there is no board yet. */
    placeholderStages: stageOptions.data ?? [],
    hasData: raw !== undefined,
    /** The error of the board query, while there is nothing to show. */
    error: enabled && !raw ? query.error : undefined,
    isLoading: enabled && query.isLoading,
    /** Failed with nothing to show. */
    isError: enabled && query.isError && !raw,
    /** Failed while showing earlier results (for example "Show more"). */
    isStale: enabled && query.isError && Boolean(raw),
    isFetching,
    limit,
    atMax,
    total,
    rows: columns.flatMap((c) => c.items),
    showMore: () =>
      setLimitState((prev) => {
        const current = prev.key === filterKey ? prev.limit : DEAL_BOARD_LIMITS[0];
        const next =
          DEAL_BOARD_LIMITS.find((l) => l > current) ??
          DEAL_BOARD_LIMITS[DEAL_BOARD_LIMITS.length - 1];
        return { key: filterKey, limit: next };
      }),
    refetch: () => void query.refetch(),
    begin,
    saved,
    discard,
    cancelUnsaved,
    isMoving,
  };
}

export type DealBoardData = ReturnType<typeof useDealBoard>;
