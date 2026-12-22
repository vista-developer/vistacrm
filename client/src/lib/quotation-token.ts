import { createLinkTokenStore } from "@/lib/link-token";

/**
 * The customer's quotation link token (feature 19b). See `lib/link-token.ts`: it comes in the
 * address fragment (`/q#token=...`) and goes only in the `X-Quotation-Token` header.
 */
export const QUOTATION_TOKEN_HEADER = "X-Quotation-Token";

const store = createLinkTokenStore("quotation-token");

export const captureQuotationToken = store.capture;

/** The token for a request header, or null when the page has none. */
export const currentQuotationToken = store.current;
