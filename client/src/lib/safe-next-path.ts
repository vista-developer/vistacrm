import { DEFAULT_AFTER_LOGIN_PATH } from "@/lib/constants";

const UNSAFE_CHARS = /[\u0000-\u001F\u007F\\]/;

/**
 * Accept only same-origin relative paths; anything else falls back to the dashboard.
 * Parsed against the current origin because browsers strip tab/CR/LF inside URLs.
 */
export function safeNextPath(next: string | null): string {
  if (!next || typeof window === "undefined") return DEFAULT_AFTER_LOGIN_PATH;
  if (!next.startsWith("/") || next.startsWith("//") || UNSAFE_CHARS.test(next)) {
    return DEFAULT_AFTER_LOGIN_PATH;
  }
  try {
    const url = new URL(next, window.location.origin);
    if (url.origin !== window.location.origin) return DEFAULT_AFTER_LOGIN_PATH;
    return url.pathname + url.search + url.hash;
  } catch {
    return DEFAULT_AFTER_LOGIN_PATH;
  }
}
