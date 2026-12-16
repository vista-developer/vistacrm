"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** After a save, wait at least this long before giving up on the lists showing the move. */
const CATCH_UP_MIN_MS = 1500;
/** While a column is still fetching, keep waiting, up to this long after the save. */
const CATCH_UP_MAX_MS = 10_000;
const CATCH_UP_POLL_MS = 400;

/**
 * A card moved by the person, drawn in its new column until the queries show it there. Every move
 * has its own token; saving, discarding and the timers act only on the move they belong to, so a
 * late answer for an earlier move never touches a newer one for the same card.
 */
export type BoardMove<Card, Column> = {
  token: number;
  id: string;
  /** The card as it was before the move. */
  card: Card;
  to: Column;
  /** `pending`: saving, or waiting for the reason dialog. `saved`: waiting for the lists. */
  phase: "pending" | "saved";
  updatedAt: string;
  /**
   * When the server answered the save (the mutation's timestamp). A column whose latest request
   * started at or after this, and has finished, shows the result.
   */
  savedAt?: number;
};

/**
 * The pending moves of a board: tokens, `begin`, `saved`, `discard`, `cancelUnsaved`, `isMoving`,
 * the waiting timers and the clean-up when the page is hidden. It knows nothing about queries:
 * the board says when a saved move is `isDone` (the lists show it) and whether any column is still
 * `fetching`.
 *
 * A move is held in state, started before the save and drawn until the lists caught up. A failed
 * or cancelled move is dropped at once; a saved one when the lists caught up, when nothing is
 * fetching any more after `CATCH_UP_MIN_MS`, or after `CATCH_UP_MAX_MS`; all of them when the page
 * is hidden. A finished move is removed from state for good.
 */
export function useBoardMoves<Card extends { id: string }, Column>({
  isDone,
  fetching,
}: {
  /** Called during render for every saved move: do the lists show it? */
  isDone: (move: BoardMove<Card, Column>) => boolean;
  /** Is any column on the board fetching? */
  fetching: boolean;
}) {
  const [moves, setMoves] = useState<BoardMove<Card, Column>[]>([]);
  const timers = useRef(new Map<number, number>());
  const nextToken = useRef(0);

  const stopTimer = useCallback((token: number) => {
    const timer = timers.current.get(token);
    if (timer !== undefined) window.clearTimeout(timer);
    timers.current.delete(token);
  }, []);

  /** Remove one move for good. */
  const discard = useCallback(
    (token: number) => {
      stopTimer(token);
      setMoves((prev) =>
        prev.some((m) => m.token === token)
          ? prev.filter((m) => m.token !== token)
          : prev,
      );
    },
    [stopTimer],
  );

  // Page hidden or left: nothing may stay pending (a save in flight still updates the cache).
  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach((timer) => window.clearTimeout(timer));
      pending.clear();
      setMoves((prev) => (prev.length === 0 ? prev : []));
    };
  }, []);

  // Draws of the latest render, for timers and the Undo observer.
  const latest = useRef<{
    moves: BoardMove<Card, Column>[];
    fetching: boolean;
  }>({ moves: [], fetching: false });

  /**
   * Draw `card` in column `to` from now on and return the token of this move. Call it
   * synchronously, before the first await. A card has one move at a time: it replaces the old one.
   */
  const begin = useCallback(
    (card: Card, to: Column): number => {
      nextToken.current += 1;
      const token = nextToken.current;
      const replaced = latest.current.moves.filter((m) => m.id === card.id);
      replaced.forEach((m) => stopTimer(m.token));
      setMoves((prev) => [
        ...prev.filter((m) => m.id !== card.id),
        {
          token,
          id: card.id,
          card,
          to,
          phase: "pending",
          updatedAt: new Date().toISOString(),
        },
      ]);
      // The ref also lists it at once, so a second call before the next render sees it.
      latest.current.moves = [
        ...latest.current.moves.filter((m) => m.id !== card.id),
        { token, id: card.id, card, to, phase: "pending", updatedAt: "" },
      ];
      return token;
    },
    [stopTimer],
  );

  /** The save worked. The card stays in the new column until the lists show it there. */
  const saved = useCallback(
    (token: number, updatedAt?: string, serverSavedAt?: number) => {
      // Local time for the waiting limit; the server's answer time for what counts as fresh.
      const localSavedAt = Date.now();
      const savedAt = serverSavedAt ?? localSavedAt;
      setMoves((prev) =>
        prev.map((m) =>
          m.token === token
            ? {
                ...m,
                phase: "saved",
                savedAt,
                updatedAt: updatedAt ?? m.updatedAt,
              }
            : m,
        ),
      );
      stopTimer(token);
      const check = () => {
        const current = latest.current;
        if (!current.moves.some((m) => m.token === token)) {
          timers.current.delete(token);
          return;
        }
        const waited = Date.now() - localSavedAt;
        if (
          waited >= CATCH_UP_MAX_MS ||
          (waited >= CATCH_UP_MIN_MS && !current.fetching)
        ) {
          discard(token);
          return;
        }
        timers.current.set(token, window.setTimeout(check, CATCH_UP_POLL_MS));
      };
      timers.current.set(token, window.setTimeout(check, CATCH_UP_MIN_MS));
    },
    [discard, stopTimer],
  );

  /** Put the card back unless it was already saved (a closed reason dialog). */
  const cancelUnsaved = useCallback(
    (token: number) => {
      if (
        latest.current.moves.some((m) => m.token === token && m.phase === "saved")
      )
        return;
      discard(token);
    },
    [discard],
  );

  const isMoving = (id: string) =>
    moves.some((m) => m.id === id && m.phase === "pending");

  // A saved move is over once the lists show it. Old data never ends a move.
  const finished = moves.filter((m) => m.phase === "saved" && isDone(m));
  if (finished.length > 0) {
    // Removed for good, so later cache changes cannot bring the move back.
    setMoves((prev) =>
      prev.filter((m) => !finished.some((f) => f.token === m.token)),
    );
  }
  const activeMoves = moves.filter((m) => !finished.includes(m));

  useEffect(() => {
    latest.current.moves = activeMoves;
    latest.current.fetching = fetching;
  });

  return { activeMoves, begin, saved, discard, cancelUnsaved, isMoving };
}
