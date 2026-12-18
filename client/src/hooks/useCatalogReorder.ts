"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { usePendingOrder } from "@/hooks/usePendingOrder";
import { isApiError } from "@/lib/api-error";

/**
 * The reorder logic of the Services and Packages lists (the same as the lead sources list):
 * one save at a time, the new order shown at once through `usePendingOrder`, focus given back
 * to the control that was used, and a polite announcement. `save` sends the whole order.
 */
export function useCatalogReorder<T extends { id: string; name: string }>({
  cached,
  isFetching,
  save,
  handleId,
  actionsId,
}: {
  cached: T[];
  isFetching: boolean;
  save: (ids: string[]) => Promise<unknown>;
  handleId: (id: string) => string;
  actionsId: (id: string) => string;
}) {
  const working = useRef(false);
  const [busy, setBusy] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const { items, begin, settle } = usePendingOrder(cached);

  const reorder = useCallback(
    async (item: T, to: number, focusElementId: string) => {
      // Not while a fetch is running: it could land after the save and show the old order.
      if (working.current || isFetching) return;
      const from = items.findIndex((s) => s.id === item.id);
      if (from < 0 || to < 0 || to >= items.length || to === from) return;
      working.current = true;
      const ids = items.map((s) => s.id);
      ids.splice(to, 0, ...ids.splice(from, 1));
      // Before any await, so it lands in the same render as the end of the drag.
      begin(ids);
      setBusy(true);
      try {
        await save(ids);
        setAnnouncement(`${item.name} moved to position ${to + 1}`);
        settle("saved");
      } catch (err) {
        settle("failed");
        toast.error(
          isApiError(err) ? err.message : "Something went wrong. Try again.",
        );
      } finally {
        working.current = false;
        setBusy(false);
        // The row moved in the DOM, so focus can be lost.
        window.requestAnimationFrame(() =>
          document.getElementById(focusElementId)?.focus(),
        );
      }
    },
    [items, isFetching, begin, settle, save],
  );

  const onReorder = useCallback(
    (item: T, toIndex: number) => void reorder(item, toIndex, handleId(item.id)),
    [reorder, handleId],
  );
  const onMove = useCallback(
    (item: T, direction: -1 | 1) => {
      const from = items.findIndex((s) => s.id === item.id);
      void reorder(item, from + direction, actionsId(item.id));
    },
    [items, reorder, actionsId],
  );

  return {
    items,
    busy,
    announcement,
    reorderDisabled: busy || isFetching,
    onReorder,
    onMove,
  };
}
