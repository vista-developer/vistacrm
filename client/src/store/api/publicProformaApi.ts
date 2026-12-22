import { fileResponseHandler } from "@/lib/file-response";
import {
  currentProformaToken,
  PROFORMA_TOKEN_HEADER,
} from "@/lib/proforma-token";
import { baseApi } from "@/store/api/baseApi";
import type { PublicProforma } from "@/types";

/**
 * The client's proforma page calls (`/p`). The link token is read from `lib/proforma-token` when
 * the request is built and goes only in the `X-Proforma-Token` header, so it never enters the Redux
 * store (query arguments are stored) and never appears in a URL or body. No cookies, no staff login,
 * no refresh: `baseApi` treats every `/public/` request that way.
 *
 * `link` (a number) is only the cache key: the page bumps it when a different link is opened in
 * the same tab.
 */
function publicRequest(
  url: string,
  extra: { method?: "GET" | "POST"; body?: unknown; file?: boolean } = {},
) {
  return {
    url,
    method: extra.method ?? "GET",
    body: extra.body,
    credentials: "omit" as const,
    cache: "no-store" as const,
    headers: { [PROFORMA_TOKEN_HEADER]: currentProformaToken() ?? "" },
    ...(extra.file ? { responseHandler: fileResponseHandler } : {}),
  };
}

const PUBLIC = { type: "PublicProforma", id: "CURRENT" } as const;

export const publicProformaApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getPublicProforma: builder.query<PublicProforma, number>({
      query: () => publicRequest("/public/proforma"),
      providesTags: [PUBLIC],
      keepUnusedDataFor: 0,
    }),
    /** The stored document, shown in a sandboxed frame. Never cached. */
    getPublicProformaDocument: builder.query<{ html: string }, number>({
      query: () => publicRequest("/public/proforma/document"),
      providesTags: [PUBLIC],
      keepUnusedDataFor: 0,
    }),
    /**
     * Opens a Stripe Checkout page: returns `{ url }` for the browser to go to. Start it with
     * `initiate(undefined, { track: false })`. Refreshes the page's answer on an error, so a state
     * that changed (paid, being confirmed, cancelled) shows.
     */
    startPublicProformaCheckout: builder.mutation<{ url: string }, void>({
      query: () =>
        publicRequest("/public/proforma/checkout", { method: "POST", body: {} }),
      invalidatesTags: (_result, error) => (error ? [PUBLIC] : []),
    }),
    /** A mutation so nothing is cached: it returns an object URL. Use `initiate(arg, { track: false })`. */
    openPublicProformaPdf: builder.mutation<string, void>({
      query: () => publicRequest("/public/proforma/pdf", { file: true }),
    }),
  }),
});

export const {
  useGetPublicProformaQuery,
  useGetPublicProformaDocumentQuery,
  useStartPublicProformaCheckoutMutation,
} = publicProformaApi;
