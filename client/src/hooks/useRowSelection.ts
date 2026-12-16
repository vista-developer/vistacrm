"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

/**
 * Ticked rows of the page on screen. `selected` is always the ticked ids that are still among
 * `rows`, so a row that disappears in a refetch drops out at once and nothing off screen can be
 * confirmed by accident. The selection is cleared when `resetKey` (the list's query) changes,
 * and in an effect cleanup, so a list that was kept mounted but hidden starts with nothing
 * ticked when it is shown again.
 */
export function useRowSelection<T extends { id: string }>(
  rows: T[],
  resetKey: string,
) {
  const [state, setState] = useState<{ key: string; ids: string[] }>({
    key: resetKey,
    ids: [],
  });

  const rowIds = useMemo(() => new Set(rows.map((r) => r.id)), [rows]);

  // Render-time resets (the same pattern the lists use for their search box): a new query or a
  // row that is gone drops its ticks before anything is painted.
  if (state.key !== resetKey) {
    setState({ key: resetKey, ids: [] });
  } else if (state.ids.some((id) => !rowIds.has(id))) {
    setState({ key: resetKey, ids: state.ids.filter((id) => rowIds.has(id)) });
  }

  useEffect(
    () => () => setState((s) => (s.ids.length === 0 ? s : { ...s, ids: [] })),
    [],
  );

  const selectedIds = useMemo(
    () =>
      state.key === resetKey ? state.ids.filter((id) => rowIds.has(id)) : [],
    [state, resetKey, rowIds],
  );
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selected = useMemo(
    () => rows.filter((r) => selectedSet.has(r.id)),
    [rows, selectedSet],
  );

  const toggle = useCallback(
    (id: string, on: boolean) =>
      setState((s) => {
        const without = s.ids.filter((x) => x !== id);
        return { ...s, ids: on ? [...without, id] : without };
      }),
    [],
  );

  const toggleAll = useCallback(
    (on: boolean, ids: string[]) =>
      setState((s) => ({ ...s, ids: on ? ids : [] })),
    [],
  );

  const clear = useCallback(
    () => setState((s) => (s.ids.length === 0 ? s : { ...s, ids: [] })),
    [],
  );

  return {
    selected,
    count: selected.length,
    isSelected: (id: string) => selectedSet.has(id),
    toggle,
    toggleAll,
    clear,
  };
}
