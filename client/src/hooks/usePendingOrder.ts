"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

/**
 * Keeps a list in the order just dropped while the new order is being saved, so rows never flash
 * back to the old order.
 *
 * Call `begin(ids)` before any `await` (it lands in the same render as the end of the drag), then
 * `settle("saved" | "failed")` when the save ends. The pending order is dropped once the cached
 * list has caught up (saved: it holds the new order; failed: it has been put back), or after
 * 1.5 s whatever happens. It is also cleared when the component is hidden or unmounted.
 */
export function usePendingOrder<T extends { id: string }>(
  cached: T[],
): {
  /** `cached`, in the pending order while one is active. */
  items: T[];
  begin: (ids: string[]) => void;
  settle: (result: "saved" | "failed") => void;
} {
  const [pendingOrder, setPendingOrder] = useState<string[] | null>(null);
  const [saveResult, setSaveResult] = useState<"saved" | "failed" | null>(null);
  const [timedOut, setTimedOut] = useState(false);

  // Saved: done once the cache holds the new order. Failed: done once it has been put back.
  const sameAsPending =
    pendingOrder !== null &&
    cached.length === pendingOrder.length &&
    cached.every((s, i) => s.id === pendingOrder[i]);
  const pendingDone =
    saveResult !== null && (timedOut || (saveResult === "saved") === sameAsPending);
  const activeOrder = pendingOrder && !pendingDone ? pendingOrder : null;

  const items = useMemo(() => {
    if (!activeOrder) return cached;
    const byId = new Map(cached.map((s) => [s.id, s]));
    const ordered = activeOrder.flatMap((id) => {
      const item = byId.get(id);
      return item ? [item] : [];
    });
    // Items added by a refetch go last; removed ones are skipped.
    const known = new Set(activeOrder);
    return [...ordered, ...cached.filter((s) => !known.has(s.id))];
  }, [cached, activeOrder]);

  // Safety net: the pending order can never stay if the cache does not settle.
  useEffect(() => {
    if (!saveResult) return;
    const timer = window.setTimeout(() => setTimedOut(true), 1500);
    return () => window.clearTimeout(timer);
  }, [saveResult]);

  // Hidden or unmounted: no pending order is kept for when the page is shown again.
  useEffect(
    () => () => {
      setPendingOrder(null);
      setSaveResult(null);
      setTimedOut(false);
    },
    [],
  );

  const begin = useCallback((ids: string[]) => {
    setPendingOrder(ids);
    setSaveResult(null);
    setTimedOut(false);
  }, []);

  const settle = useCallback((result: "saved" | "failed") => {
    setSaveResult(result);
  }, []);

  return { items, begin, settle };
}
