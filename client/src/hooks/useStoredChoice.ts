"use client";

import { useCallback, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
/** What was chosen this session, used when storage is blocked or full. */
const memory = new Map<string, string>();

function subscribe(callback: () => void): () => void {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

/**
 * A choice remembered on this device under `key` (for example the dashboard's chart tab). Returns
 * the stored value when it is one of `allowed`, else null; null as well on the server and during
 * hydration, so the first client render equals the server render. `choose` stores a new value.
 */
export function useStoredChoice<T extends string>(
  key: string,
  allowed: readonly T[],
): { stored: T | null; choose: (value: T) => void } {
  const read = useCallback((): T | null => {
    let raw: string | null = memory.get(key) ?? null;
    try {
      raw = window.localStorage.getItem(key) ?? raw;
    } catch {
      // Storage is blocked: the session choice (if any) stands.
    }
    return allowed.find((value) => value === raw) ?? null;
  }, [key, allowed]);
  const stored = useSyncExternalStore(subscribe, read, () => null);
  const choose = useCallback(
    (value: T) => {
      memory.set(key, value);
      try {
        window.localStorage.setItem(key, value);
      } catch {
        // Storage is blocked or full: the choice lasts until reload, through `memory`.
      }
      listeners.forEach((listener) => listener());
    },
    [key],
  );
  return { stored, choose };
}
