/**
 * The address of a proforma's page, as the server answers a click on "Pay now". It holds the link
 * token, so it is checked before the browser goes there: it must be on this site's own origin and
 * on the path `/p`. Anything else (another site, another path, a script address) is refused.
 * Returns the address to go to, or null. Never log, store or show the result.
 */
export function ownProformaAddress(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.origin !== window.location.origin) return null;
    if (url.pathname !== "/p") return null;
    return url.href;
  } catch {
    return null;
  }
}
