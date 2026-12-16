import { baseApi } from "@/store/api/baseApi";
import type {
  CreateLeadSourceRequest,
  LeadSource,
  LeadSourceOption,
  ListLeadSourceOptionsParams,
  Paginated,
  UpdateLeadSourceRequest,
} from "@/types";

const SOURCE_LIST = { type: "LeadSource", id: "LIST" } as const;
const SOURCE_OPTIONS = { type: "LeadSource", id: "OPTIONS" } as const;
/** A renamed source shows on lead rows. */
const LEADS = { type: "Lead" } as const;

export const leadSourcesApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    /** Always the whole list (at most 50), inactive sources included, in display order. */
    listLeadSources: builder.query<Paginated<LeadSource>, void>({
      query: () => "/lead-sources",
      providesTags: (result) => [
        SOURCE_LIST,
        ...(result?.items.map(({ id }) => ({
          type: "LeadSource" as const,
          id,
        })) ?? []),
      ],
    }),
    /** Sources for pickers and filters, in admin order. Needs `LEADS.view` only. */
    listLeadSourceOptions: builder.query<
      Paginated<LeadSourceOption>,
      ListLeadSourceOptionsParams | void
    >({
      query: (params) => ({
        url: "/lead-sources/options",
        params: params ?? undefined,
      }),
      providesTags: [SOURCE_OPTIONS],
    }),
    createLeadSource: builder.mutation<LeadSource, CreateLeadSourceRequest>({
      query: (body) => ({ url: "/lead-sources", method: "POST", body }),
      invalidatesTags: [SOURCE_LIST, SOURCE_OPTIONS],
    }),
    updateLeadSource: builder.mutation<
      LeadSource,
      { id: string } & UpdateLeadSourceRequest
    >({
      query: ({ id, ...body }) => ({
        url: `/lead-sources/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "LeadSource", id },
        SOURCE_LIST,
        SOURCE_OPTIONS,
        LEADS,
      ],
    }),
    orderLeadSources: builder.mutation<Paginated<LeadSource>, string[]>({
      query: (ids) => ({
        url: "/lead-sources/order",
        method: "PUT",
        body: { ids },
      }),
      // The list shows the new order at once; it goes back if saving fails.
      async onQueryStarted(ids, { dispatch, queryFulfilled }) {
        const patch = dispatch(
          leadSourcesApi.util.updateQueryData(
            "listLeadSources",
            undefined,
            (draft) => {
              const byId = new Map(draft.items.map((s) => [s.id, s]));
              const ordered = ids.flatMap((id) => {
                const item = byId.get(id);
                return item ? [item] : [];
              });
              // Only reorder when the ids match the list; otherwise leave it to the refetch.
              if (ordered.length === draft.items.length) draft.items = ordered;
            },
          ),
        );
        try {
          // The response is the saved list, so it replaces the guess and no refetch is needed.
          const { data } = await queryFulfilled;
          dispatch(
            leadSourcesApi.util.updateQueryData(
              "listLeadSources",
              undefined,
              (draft) => {
                draft.items = data.items;
              },
            ),
          );
        } catch {
          patch.undo();
        }
      },
      // Saving returns the new list. A failure (a stale order is a 409) refetches the real one.
      invalidatesTags: (_result, error) =>
        error ? [SOURCE_LIST, SOURCE_OPTIONS] : [SOURCE_OPTIONS],
    }),
    deleteLeadSource: builder.mutation<{ id: string }, string>({
      query: (id) => ({ url: `/lead-sources/${id}`, method: "DELETE" }),
      invalidatesTags: (_result, _error, id) => [
        { type: "LeadSource", id },
        SOURCE_LIST,
        SOURCE_OPTIONS,
      ],
    }),
  }),
});

export const {
  useListLeadSourcesQuery,
  useListLeadSourceOptionsQuery,
  useCreateLeadSourceMutation,
  useUpdateLeadSourceMutation,
  useOrderLeadSourcesMutation,
  useDeleteLeadSourceMutation,
} = leadSourcesApi;
