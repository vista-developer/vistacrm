import { createLinkTokenStore } from "@/lib/link-token";

/**
 * The customer's proforma link token (feature 20). It comes in the address fragment
 * (`/p#token=...`) and goes only in the `X-Proforma-Token` header. Its own storage key keeps it
 * apart from the quotation token.
 */
export const PROFORMA_TOKEN_HEADER = "X-Proforma-Token";

const store = createLinkTokenStore("proforma-token");

export const captureProformaToken = store.capture;

/** The token for a request header, or null when the page has none. */
export const currentProformaToken = store.current;
