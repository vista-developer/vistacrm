import { baseApi } from "@/store/api/baseApi";
import { exportCountQuery, exportFileQuery } from "@/store/api/exportEndpoints";
import type { ExportCount, ExportCountParams, ExportParams, ExportedFile } from "@/types";
import type {
  CreateDealRequest,
  DealBoard,
  DealBoardParams,
  DealDetail,
  DealListItem,
  DealVatSplitRequest,
  DealStageMove,
  HistoryParams,
  ListDealsParams,
  MoveDealStageRequest,
  Paginated,
  UpdateDealRequest,
  VatSplitResult,
} from "@/types";

const DEAL_LIST = { type: "Deal", id: "LIST" } as const;
const TAG_OPTIONS = { type: "Tag", id: "OPTIONS" } as const;
/** What a user owns changes when a deal is added or archived. */
const OWNED = { type: "User", id: "OWNED" } as const;

const CURRENCY_SETTING = { type: "Setting", id: "CURRENCY" } as const;
/** Every deal read shows the catalog item's current name, so a catalog change refreshes them all. */
const DEAL_CATALOG = { type: "Deal", id: "CATALOG" } as const;
/** The catalog lists count the deals that use an item. */
const CATALOG_USAGE = [
  { type: "Service", id: "LIST" } as const,
  { type: "ServicePackage", id: "LIST" } as const,
];

/** The usage counts change only when the request touches the catalog link. */
function usageTags(link: { serviceId?: unknown; packageId?: unknown } | undefined) {
  return link && (link.serviceId !== undefined || link.packageId !== undefined)
    ? CATALOG_USAGE
    : [];
}

export const dealsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    exportDealsCount: builder.query<ExportCount, ExportCountParams<ListDealsParams>>({
      query: exportCountQuery<ListDealsParams>("/deals/export/count"),
      providesTags: [{ type: "Deal", id: "LIST" }],
      keepUnusedDataFor: 0,
    }),
    exportDeals: builder.mutation<ExportedFile, ExportParams<ListDealsParams>>({
      query: exportFileQuery<ListDealsParams>("/deals/export"),
      invalidatesTags: ["AuditLog"],
    }),
    listDeals: builder.query<Paginated<DealListItem>, ListDealsParams | void>({
      query: (params) => ({ url: "/deals", params: params ?? undefined }),
      providesTags: (result) => [
        DEAL_LIST,
        DEAL_CATALOG,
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
        DEAL_CATALOG,
        ...(result?.columns.flatMap((column) =>
          column.items.map(({ id }) => ({ type: "Deal" as const, id })),
        ) ?? []),
      ],
    }),
    getDeal: builder.query<DealDetail, string>({
      query: (id) => `/deals/${id}`,
      providesTags: (_result, _error, id) => [
        { type: "Deal", id },
        DEAL_CATALOG,
      ],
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
      invalidatesTags: (_result, _error, body) => [
        DEAL_LIST,
        OWNED,
        TAG_OPTIONS,
        CURRENCY_SETTING,
        ...usageTags(body),
      ],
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
      invalidatesTags: (_result, _error, { id, body }) => [
        { type: "Deal", id },
        DEAL_LIST,
        TAG_OPTIONS,
        CURRENCY_SETTING,
        ...usageTags(body),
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
        { type: "Engagement", id: `deal-${id}` },
        DEAL_LIST,
        { type: "DealStageHistory", id },
        ...(error ? [{ type: "Pipeline", id: "OPTIONS" } as const] : []),
      ],
    }),
    /** A pure calculation by the server for the value fields. No tags; nothing is stored. */
    previewDealVat: builder.query<VatSplitResult, DealVatSplitRequest>({
      query: (body) => ({ url: "/deals/vat-split", method: "POST", body }),
      keepUnusedDataFor: 30,
    }),
    archiveDeal: builder.mutation<DealDetail, string>({
      query: (id) => ({
        url: `/deals/${id}/archive`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Deal", id },
        { type: "Engagement", id: `deal-${id}` },
        DEAL_LIST,
        OWNED,
        "FollowUp",
        "Attachment",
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
        { type: "Engagement", id: `deal-${id}` },
        DEAL_LIST,
        OWNED,
        "FollowUp",
        "Attachment",
      ],
    }),
  }),
});

export const {
  useListDealsQuery,
  useGetDealBoardQuery,
  useGetDealQuery,
  useListDealStageHistoryQuery,
  useCreateDealMutation,
  useUpdateDealMutation,
  usePreviewDealVatQuery,
  useMoveDealStageMutation,
  useArchiveDealMutation,
  useUnarchiveDealMutation,
} = dealsApi;
