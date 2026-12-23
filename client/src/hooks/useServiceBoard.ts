"use client";

import { useState } from "react";
import { useBoardMoves, type BoardMove } from "@/hooks/useBoardMoves";
import {
  SERVICE_BOARD_LIMITS,
  SERVICE_BOARD_STATUSES,
} from "@/lib/service-work";
import { useGetServiceBoardQuery } from "@/store/api/clientServicesApi";
import type {
  ServiceBoardParams,
  ServiceBoardStatus,
  ServiceWorkCard,
} from "@/types";

type BoardFilters = Omit<ServiceBoardParams, "limit">;
type Move = BoardMove<ServiceWorkCard, ServiceBoardStatus>;

export type ServiceColumnState = {
  status: ServiceBoardStatus;
  /** What to draw: the loaded work with the pending moves applied. */
  items: ServiceWorkCard[];
  /** The total with the pending moves applied. */
  total: number;
  /** More work exists than is loaded. */
  hasMore: boolean;
  /** The limit is the API maximum, so more can only be reached by narrowing down. */
  atMax: boolean;
};

/** Earliest due date first, as the server lists the open columns. */
function byDue(a: ServiceWorkCard, b: ServiceWorkCard): number {
  return a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id);
}

/**
 * Data of the services board: one query for every column (`GET /service-cycles/board`), a "show
 * more" that raises the limit of the whole board, and the cards that were just moved. The move
 * state lives in `useBoardMoves`, as on the deals board: a move is drawn in its new column from the
 * same render as the drop, until a request that started after the save has finished.
 */
export function useServiceBoard({
  enabled,
  filters,
}: {
  /** False in list view: no query runs. */
  enabled: boolean;
  /** Search and the filters. Changing them resets "show more". */
  filters: BoardFilters;
}) {
  const filterKey = JSON.stringify(filters);
  const [limitState, setLimitState] = useState<{ key: string; limit: number }>({
    key: filterKey,
    limit: SERVICE_BOARD_LIMITS[0],
  });
  const limit =
    limitState.key === filterKey ? limitState.limit : SERVICE_BOARD_LIMITS[0];
  const atMax = limit >= SERVICE_BOARD_LIMITS[SERVICE_BOARD_LIMITS.length - 1];

  const query = useGetServiceBoardQuery(
    { ...filters, limit },
    { skip: !enabled },
  );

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

  // Has the board been fetched since the save of `m`? Only a request that STARTED after the server
  // answered the save can show it.
  const fresh = (m: Move) =>
    m.savedAt !== undefined &&
    query.startedTimeStamp !== undefined &&
    query.startedTimeStamp >= m.savedAt &&
    (query.fulfilledTimeStamp ?? 0) >= query.startedTimeStamp;

  const isDone = (m: Move) => !raw || fresh(m);
  const isFetching = enabled && query.isFetching;
  const { activeMoves, begin, saved, discard, cancelUnsaved, isMoving } =
    useBoardMoves<ServiceWorkCard, ServiceBoardStatus>({
      isDone,
      fetching: isFetching,
    });

  const byStatus = new Map((raw?.columns ?? []).map((c) => [c.status, c]));
  const columns: ServiceColumnState[] = raw
    ? SERVICE_BOARD_STATUSES.map((status) => {
        const column = byStatus.get(status) ?? { status, total: 0, items: [] };
        let items = column.items.filter((i) => i.status === status);
        let total = column.total;
        for (const move of activeMoves) {
          if (fresh(move)) continue;
          const listed = column.items.some((i) => i.id === move.id);
          if (move.to !== status) {
            if (listed) {
              items = items.filter((i) => i.id !== move.id);
              total = Math.max(0, total - 1);
            }
          } else if (
            !column.items.some((i) => i.id === move.id && i.status === status)
          ) {
            const card: ServiceWorkCard = {
              ...move.card,
              status,
              updatedAt: move.updatedAt,
            };
            // Done is newest first (the server orders it by completed date), so a card just
            // finished goes to the top; the other columns go by due date.
            const at =
              status === "DONE" ? 0 : items.findIndex((i) => byDue(card, i) < 0);
            items = [...items];
            items.splice(at === -1 ? items.length : at, 0, card);
            // A stale answer that still has the work (in its old column) already counts it.
            if (!listed) total += 1;
          }
        }
        return {
          status,
          items,
          total,
          hasMore: column.items.length < column.total,
          atMax,
        };
      })
    : [];

  const total = raw ? columns.reduce((sum, c) => sum + c.total, 0) : undefined;

  return {
    columns,
    hasData: raw !== undefined,
    /** The error of the board query, while there is nothing to show. */
    error: enabled && !raw ? query.error : undefined,
    isLoading: enabled && query.isLoading,
    /** Failed with nothing to show. */
    isError: enabled && query.isError && !raw,
    /** Failed while showing earlier results (for example "Show more"). */
    isStale: enabled && query.isError && Boolean(raw),
    isFetching,
    atMax,
    total,
    rows: columns.flatMap((c) => c.items),
    showMore: () =>
      setLimitState((prev) => {
        const current =
          prev.key === filterKey ? prev.limit : SERVICE_BOARD_LIMITS[0];
        const next =
          SERVICE_BOARD_LIMITS.find((l) => l > current) ??
          SERVICE_BOARD_LIMITS[SERVICE_BOARD_LIMITS.length - 1];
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

export type ServiceBoardData = ReturnType<typeof useServiceBoard>;
