"use client";

import { useCallback, useSyncExternalStore } from "react";

export type StoredLayout = "list" | "board";

/** Storage keys, one per page that has a list and a board. */
export const LEADS_LAYOUT_KEY = "vista.leads.layout";
export const DEALS_LAYOUT_KEY = "vista.deals.layout";
export const SERVICES_LAYOUT_KEY = "vista.services.layout";

const listeners = new Set<() => void>();

export function isStoredLayout(value: string | null): value is StoredLayout {
  return value === "list" || value === "board";
}

function subscribe(callback: () => void): () => void {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

/** Remember the layout chosen on this device. */
export function storeLayout(key: string, layout: StoredLayout) {
  try {
    window.localStorage.setItem(key, layout);
  } catch {
    // Storage can be blocked or full; the choice then lasts only until reload.
  }
  listeners.forEach((listener) => listener());
}

/**
 * The layout remembered on this device under `key`. `"unknown"` on the server and during
 * hydration, so the first client render equals the server render; the stored value applies right
 * after.
 */
export function useStoredLayout(
  key: string,
): StoredLayout | "none" | "unknown" {
  const read = useCallback((): StoredLayout | "none" => {
    try {
      const raw = window.localStorage.getItem(key);
      return isStoredLayout(raw) ? raw : "none";
    } catch {
      return "none";
    }
  }, [key]);
  return useSyncExternalStore(subscribe, read, () => "unknown" as const);
}
