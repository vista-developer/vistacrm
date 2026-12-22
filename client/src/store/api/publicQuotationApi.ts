import { fileResponseHandler } from "@/lib/file-response";
import {
  currentQuotationToken,
  QUOTATION_TOKEN_HEADER,
} from "@/lib/quotation-token";
import { baseApi } from "@/store/api/baseApi";
import type { AcceptPublicQuotationRequest, PublicQuotation } from "@/types";

/**
 * The customer page's calls. The link token is read from `lib/quotation-token` when the request is
 * built and goes only in the `X-Quotation-Token` header, so it never enters the Redux store (query
 * arguments are stored) and never appears in a URL or body. Cookies are not sent: these routes
 * ignore them, and `baseApi` adds no login to a `/public/` request and never refreshes one.
 *
 * `link` (a number) is only the cache key: the page bumps it when a different link is opened in
 * the same tab, so the old answer is not shown for the new link.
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
    headers: { [QUOTATION_TOKEN_HEADER]: currentQuotationToken() ?? "" },
    ...(extra.file ? { responseHandler: fileResponseHandler } : {}),
  };
}

const PUBLIC = { type: "PublicQuotation", id: "CURRENT" } as const;

export const publicQuotationApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getPublicQuotation: builder.query<PublicQuotation, number>({
      query: () => publicRequest("/public/quotation"),
      providesTags: [PUBLIC],
      keepUnusedDataFor: 0,
    }),
    /** The stored document, shown in a sandboxed frame. Never cached. */
    getPublicQuotationDocument: builder.query<{ html: string }, number>({
      query: () => publicRequest("/public/quotation/document"),
      keepUnusedDataFor: 0,
    }),
    /** Also refreshes on a 409 (already accepted, expired, replaced), so the page shows the truth. */
    acceptPublicQuotation: builder.mutation<
      PublicQuotation,
      AcceptPublicQuotationRequest
    >({
      query: (body) =>
        publicRequest("/public/quotation/accept", { method: "POST", body }),
      invalidatesTags: [PUBLIC],
    }),
    /**
     * The address of the proforma's page, made on the client's click. It holds a token, so it must
     * never be kept: always start it with `initiate(undefined, { track: false })`, check it with
     * `lib/proforma-link`, go there, and let it go out of scope. Writes nothing. Refreshes the
     * page's answer on an error (409: not ready yet), so the next step shows what is true now.
     */
    openPublicProforma: builder.mutation<{ url: string }, void>({
      query: () =>
        publicRequest("/public/quotation/proforma", { method: "POST", body: {} }),
      invalidatesTags: (_result, error) => (error ? [PUBLIC] : []),
    }),
    /** A mutation so nothing is cached: it returns an object URL. Use `initiate(arg, { track: false })`. */
    openPublicPdf: builder.mutation<string, void>({
      query: () => publicRequest("/public/quotation/pdf", { file: true }),
    }),
    openPublicSignedPdf: builder.mutation<string, void>({
      query: () => publicRequest("/public/quotation/signed-pdf", { file: true }),
    }),
  }),
});

export const {
  useGetPublicQuotationQuery,
  useGetPublicQuotationDocumentQuery,
  useAcceptPublicQuotationMutation,
} = publicQuotationApi;
