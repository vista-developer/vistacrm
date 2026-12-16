"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();

function subscribe(callback: () => void): () => void {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

function readRaw(storageKey: string): string | null {
  try {
    return window.localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

function writeRaw(storageKey: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(storageKey);
    else window.localStorage.setItem(storageKey, value);
  } catch {
    // Storage can be blocked or full; the choice then lasts only until reload.
  }
  listeners.forEach((listener) => listener());
}

/** Reads the stored list of hidden column keys. Anything unexpected falls back to "none hidden". */
function parseHidden<K extends string>(
  raw: string | null,
  columns: readonly K[],
): K[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return columns.filter((key) => parsed.includes(key));
  } catch {
    return [];
  }
}

/**
 * Per-list column visibility, remembered in localStorage. Uses `useSyncExternalStore`
 * so the server render and first client render show every column (no hydration mismatch)
 * and the stored choice applies right after hydration.
 */
export function useColumnVisibility<K extends string>(
  storageKey: string,
  columns: readonly K[],
  /** Columns hidden until the user chooses otherwise. Keep it a module constant. */
  defaultHidden: readonly K[] = [],
) {
  const raw = useSyncExternalStore(
    subscribe,
    () => readRaw(storageKey),
    () => null,
  );

  const hidden = useMemo(
    () =>
      raw === null
        ? columns.filter((key) => defaultHidden.includes(key))
        : parseHidden(raw, columns),
    [raw, columns, defaultHidden],
  );

  const isVisible = useCallback((key: K) => !hidden.includes(key), [hidden]);

  const setVisible = useCallback(
    (key: K, visible: boolean) => {
      const next = columns.filter((k) =>
        k === key ? !visible : hidden.includes(k),
      );
      // With default-hidden columns an empty list is a real choice, so it is stored.
      writeRaw(
        storageKey,
        next.length > 0 || defaultHidden.length > 0
          ? JSON.stringify(next)
          : null,
      );
    },
    [columns, defaultHidden, hidden, storageKey],
  );

  const reset = useCallback(() => writeRaw(storageKey, null), [storageKey]);

  const isDefault =
    hidden.length === defaultHidden.length &&
    hidden.every((key) => defaultHidden.includes(key));
  return { isVisible, setVisible, reset, isDefault };
}
