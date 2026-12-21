/**
 * The customer's link token (feature 19b). It arrives once, in the address fragment
 * (`/q#token=...`), which no server, log or referrer ever sees. It is then stripped from the
 * address bar, held in memory and in `sessionStorage` (so a refresh keeps working), and sent only
 * in the `X-Quotation-Token` header. It is never put in the Redux store, a URL, a log or a
 * message. Storage can be blocked (private modes, strict settings): memory alone then carries the
 * page until it is left.
 */
const STORAGE_KEY = "quotation-token";
export const QUOTATION_TOKEN_HEADER = "X-Quotation-Token";

/** base64url id, a dot, base64url signature. Loose on purpose: the server decides. */
const SHAPE = /^[A-Za-z0-9_-]{8,64}\.[A-Za-z0-9_-]{16,128}$/;

let memory: string | null = null;

function fromFragment(): string | null {
  const hash = window.location.hash;
  if (hash.length < 2) return null;
  const value = new URLSearchParams(hash.slice(1)).get("token");
  return value && SHAPE.test(value) ? value : null;
}

function fromStorage(): string | null {
  try {
    const value = window.sessionStorage.getItem(STORAGE_KEY);
    return value && SHAPE.test(value) ? value : null;
  } catch {
    return null;
  }
}

function keep(token: string) {
  memory = token;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, token);
  } catch {
    // Blocked storage: memory still holds it.
  }
}

/** Removes the fragment from the address bar without adding a history entry. */
function stripFragment() {
  const { pathname, search } = window.location;
  window.history.replaceState(window.history.state, "", `${pathname}${search}`);
}

/**
 * Reads the token: a fragment first (and removes it), else memory, else storage. Safe to call
 * twice (React strict mode runs effects twice): the first call moves the token into memory, so the
 * second finds it there. `fresh` is true only when a new token was taken from the fragment.
 */
export function captureQuotationToken(): {
  token: string | null;
  fresh: boolean;
} {
  const hash = window.location.hash;
  const found = fromFragment();
  if (found) {
    const fresh = found !== memory;
    keep(found);
    stripFragment();
    return { token: found, fresh };
  }
  // A fragment that is not a token (a stray "#") is removed too.
  if (hash.length > 0) stripFragment();
  if (memory) return { token: memory, fresh: false };
  const stored = fromStorage();
  if (stored) memory = stored;
  return { token: stored, fresh: false };
}

/** The token for a request header, or null when the page has none. */
export function currentQuotationToken(): string | null {
  return memory ?? fromStorage();
}
