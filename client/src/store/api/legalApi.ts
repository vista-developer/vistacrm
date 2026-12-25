import { baseApi } from "@/store/api/baseApi";
import type { LegalEntity } from "@/types";

/** The firm's details for the public legal pages. Saving Settings > Company refreshes it. */
export const LEGAL_ENTITY_TAG = { type: "Setting", id: "LEGAL" } as const;

export const legalApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    /** Public: no sign-in. Six fields only; the server caches it for five minutes. */
    getLegalEntity: builder.query<LegalEntity, void>({
      query: () => "/public/legal-entity",
      providesTags: [LEGAL_ENTITY_TAG],
    }),
  }),
});

export const { useGetLegalEntityQuery } = legalApi;
