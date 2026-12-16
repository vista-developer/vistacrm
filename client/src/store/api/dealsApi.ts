import { baseApi } from "@/store/api/baseApi";
import type {
  CreateDealRequest,
  DealBoard,
  DealBoardParams,
  DealDetail,
  DealListItem,
  DealStageMove,
  HistoryItem,
  HistoryParams,
  ListDealsParams,
  MoveDealStageRequest,
  Paginated,
  UpdateDealRequest,
} from "@/types";

const DEAL_LIST = { type: "Deal", id: "LIST" } as const;
const TAG_OPTIONS = { type: "Tag", id: "OPTIONS" } as const;
/** What a user owns changes when a deal is added or archived. */
const OWNED = { type: "User", id: "OWNED" } as const;

const CURRENCY_SETTING = { type: "Setting", id: "CURRENCY" } as const;

export const dealsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listDeals: builder.query<Paginated<DealListItem>, ListDealsParams | void>({
      query: (params) => ({ url: "/deals", params: params ?? undefined }),
      providesTags: (result) => [
        DEAL_LIST,
        ...(result?.items.map(({ id }) => ({ type: "Deal" as const, id })) ??
          []),
      ],
    }),
    /** Every column in one request; `limit` applies to each column. */
    getDealBoard: builder.query<DealBoard, DealBoardParams | void>({
      query: (params) => ({
        url: "/deals/board",
        params: params ?? undefined,
      }),
      providesTags: (result) => [
        DEAL_LIST,
        ...(result?.columns.flatMap((column) =>
          column.items.map(({ id }) => ({ type: "Deal" as const, id })),
        ) ?? []),
      ],
    }),
    getDeal: builder.query<DealDetail, string>({
      query: (id) => `/deals/${id}`,
      providesTags: (_result, _error, id) => [{ type: "Deal", id }],
    }),
    getDealHistory: builder.query<Paginated<HistoryItem>, HistoryParams>({
      query: ({ id, ...params }) => ({ url: `/deals/${id}/history`, params }),
      providesTags: (_result, _error, { id }) => [{ type: "Deal", id }],
    }),
    listDealStageHistory: builder.query<
      Paginated<DealStageMove>,
      HistoryParams
    >({
      query: ({ id, ...params }) => ({
        url: `/deals/${id}/stage-history`,
        params,
      }),
      providesTags: (_result, _error, { id }) => [
        { type: "DealStageHistory", id },
      ],
    }),
    createDeal: builder.mutation<DealDetail, CreateDealRequest>({
      query: (body) => ({ url: "/deals", method: "POST", body }),
      invalidatesTags: [DEAL_LIST, OWNED, TAG_OPTIONS, CURRENCY_SETTING],
    }),
    updateDeal: builder.mutation<
      DealDetail,
      { id: string; body: UpdateDealRequest }
    >({
      query: ({ id, body }) => ({
        url: `/deals/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "Deal", id },
        DEAL_LIST,
        TAG_OPTIONS,
        CURRENCY_SETTING,
      ],
    }),
    /** `expectedUpdatedAt` is the If-Match precondition (Undo sends it). */
    moveDealStage: builder.mutation<
      DealDetail,
      { id: string; body: MoveDealStageRequest; expectedUpdatedAt?: string }
    >({
      query: ({ id, body, expectedUpdatedAt }) => ({
        url: `/deals/${id}/stage`,
        method: "PATCH",
        headers: expectedUpdatedAt
          ? { "If-Match": `"${expectedUpdatedAt}"` }
          : undefined,
        body,
      }),
      // A failed move may mean the stages changed under the board, so the options refetch too.
      invalidatesTags: (_result, error, { id }) => [
        { type: "Deal", id },
        DEAL_LIST,
        { type: "DealStageHistory", id },
        ...(error ? [{ type: "Pipeline", id: "OPTIONS" } as const] : []),
      ],
    }),
    archiveDeal: builder.mutation<DealDetail, string>({
      query: (id) => ({
        url: `/deals/${id}/archive`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Deal", id },
        DEAL_LIST,
        OWNED,
      ],
    }),
    unarchiveDeal: builder.mutation<DealDetail, string>({
      query: (id) => ({
        url: `/deals/${id}/unarchive`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Deal", id },
        DEAL_LIST,
        OWNED,
      ],
    }),
  }),
});

export const {
  useListDealsQuery,
  useGetDealBoardQuery,
  useGetDealQuery,
  useGetDealHistoryQuery,
  useListDealStageHistoryQuery,
  useCreateDealMutation,
  useUpdateDealMutation,
  useMoveDealStageMutation,
  useArchiveDealMutation,
  useUnarchiveDealMutation,
} = dealsApi;
