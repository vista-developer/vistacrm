import { baseApi } from "@/store/api/baseApi";
import { exportCountQuery, exportFileQuery } from "@/store/api/exportEndpoints";
import type { ExportCount, ExportCountParams, ExportParams, ExportedFile } from "@/types";
import type {
  ClientDetail,
  ClientListItem,
  EngagementDetail,
  ListClientsParams,
  Paginated,
} from "@/types";

export const clientsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    exportClientsCount: builder.query<ExportCount, ExportCountParams<ListClientsParams>>({
      query: exportCountQuery<ListClientsParams>("/clients/export/count"),
      providesTags: [{ type: "Client", id: "LIST" }],
      keepUnusedDataFor: 0,
    }),
    exportClients: builder.mutation<ExportedFile, ExportParams<ListClientsParams>>({
      query: exportFileQuery<ListClientsParams>("/clients/export"),
      invalidatesTags: ["AuditLog"],
    }),
    listClients: builder.query<
      Paginated<ClientListItem>,
      ListClientsParams | void
    >({
      query: (params) => ({ url: "/clients", params: params ?? undefined }),
      providesTags: (result) => [
        { type: "Client", id: "LIST" },
        ...(result?.items.map(({ id }) => ({ type: "Client" as const, id })) ??
          []),
      ],
    }),
    getClient: builder.query<ClientDetail, string>({
      query: (id) => `/clients/${id}`,
      providesTags: (_result, _error, id) => [{ type: "Client", id }],
    }),
    getClientEngagements: builder.query<EngagementDetail[], string>({
      query: (id) => `/clients/${id}/engagements`,
      providesTags: (result, _error, id) => [
        { type: "Engagement", id: `ACCOUNT-${id}` },
        ...(result?.map(({ id: eid }) => ({
          type: "Engagement" as const,
          id: eid,
        })) ?? []),
      ],
    }),
  }),
});

export const {
  useListClientsQuery,
  useGetClientQuery,
  useGetClientEngagementsQuery,
} = clientsApi;
