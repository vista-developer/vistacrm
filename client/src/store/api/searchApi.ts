import { baseApi } from "@/store/api/baseApi";
import type { SearchResult } from "@/types";

export const searchApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    search: builder.query<SearchResult, { q: string; limit?: number }>({
      query: ({ q, limit }) => ({ url: "/search", params: { q, limit } }),
      // Type-level tags: any edit of these records refetches an open search.
      providesTags: [
        "Lead",
        "Account",
        "Contact",
        "Deal",
        "Quotation",
        "Proforma",
      ],
      keepUnusedDataFor: 30,
    }),
  }),
});

export const { useSearchQuery } = searchApi;
