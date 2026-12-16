"use client";

import { useSyncExternalStore } from "react";

const PREFIX = "vista:list-url:";
const listeners = new Set<() => void>();

/** Only in-app paths under `basePath` ("/companies" or "/companies?..."), never another origin. */
function isSafe(basePath: string, url: string): boolean {
  if (url !== basePath && !url.startsWith(`${basePath}?`)) return false;
  return !/[\\\r\n]|\/\/|:/.test(url.slice(basePath.length));
}

function read(basePath: string): string {
  try {
    const stored = window.sessionStorage.getItem(PREFIX + basePath);
    return stored && isSafe(basePath, stored) ? stored : basePath;
  } catch {
    return basePath;
  }
}

/** Forget every remembered list URL (sign-out, expired session): it can hold the last user's search text. */
export function clearListReturnUrls(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const key = window.sessionStorage.key(i);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    keys.forEach((key) => window.sessionStorage.removeItem(key));
  } catch {
    // Storage unavailable: nothing was remembered.
  }
  listeners.forEach((listener) => listener());
}

/** Remembers the list's current path and query so a detail page can link back to it. */
export function rememberListUrl(basePath: string, url: string): void {
  if (!isSafe(basePath, url)) return;
  try {
    if (window.sessionStorage.getItem(PREFIX + basePath) === url) return;
    window.sessionStorage.setItem(PREFIX + basePath, url);
  } catch {
    return;
  }
  listeners.forEach((listener) => listener());
}

function subscribe(callback: () => void): () => void {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

/** Last list URL, or `basePath` on a direct visit. The server and first client render use `basePath`. */
export function useListReturnUrl(basePath: string): string {
  return useSyncExternalStore(
    subscribe,
    () => read(basePath),
    () => basePath,
  );
}
