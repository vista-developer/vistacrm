import { fileResponseHandler } from "@/lib/file-response";
import { baseApi } from "@/store/api/baseApi";
import { exportCountQuery, exportFileQuery } from "@/store/api/exportEndpoints";
import type { ExportCount, ExportCountParams, ExportParams, ExportedFile } from "@/types";
import { UPLOAD_PROGRESS_HEADER } from "@/lib/upload-fetch";
import type {
  DealQuotations,
  DecideQuotationRequest,
  ListQuotationsParams,
  Paginated,
  PreviewQuotationTotalsRequest,
  QuotationDetail,
  QuotationListItem,
  QuotationSendOptions,
  QuotationSettings,
  QuotationTotals,
  SaveQuotationSettingsRequest,
  SendQuotationRequest,
  UpdateQuotationRequest,
} from "@/types";

const LIST = { type: "Quotation", id: "LIST" } as const;
const QUOTATIONS_SETTING = { type: "Setting", id: "QUOTATIONS" } as const;

const dealTag = (dealId: string) =>
  ({ type: "Quotation", id: `DEAL-${dealId}` }) as const;

/** The quotation lines are counted on the catalog lists ("on 2 quotations"). */
const CATALOG_USAGE = [
  { type: "Service", id: "LIST" } as const,
  { type: "ServicePackage", id: "LIST" } as const,
];

/** Every write that changes what a quotation holds. */
function afterChange(id: string, dealId: string) {
  return [
    { type: "Quotation" as const, id },
    LIST,
    dealTag(dealId),
    // The deal card's "Set up client" follows the quotations of the deal.
    { type: "Engagement" as const, id: `deal-${dealId}` },
    ...CATALOG_USAGE,
  ];
}

/** The deal's timeline and the bell, which a send writes to. */
function afterSend(id: string, dealId: string) {
  return [
    { type: "Quotation" as const, id },
    { type: "Quotation" as const, id: `SEND-${id}` },
    LIST,
    dealTag(dealId),
    { type: "Engagement" as const, id: `deal-${dealId}` },
    { type: "Activity" as const, id: `DEALS:${dealId}` },
    "Notification" as const,
  ];
}

/** A link change touches the quotation, its deal's list and the send dialog's options. */
function afterLink(id: string, dealId: string) {
  return [
    { type: "Quotation" as const, id },
    { type: "Quotation" as const, id: `SEND-${id}` },
    dealTag(dealId),
  ];
}

const ifMatch = (updatedAt: string) => ({ "If-Match": `"${updatedAt}"` });

export const quotationsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    exportQuotationsCount: builder.query<ExportCount, ExportCountParams<ListQuotationsParams>>({
      query: exportCountQuery<ListQuotationsParams>("/quotations/export/count"),
      providesTags: [{ type: "Quotation", id: "LIST" }],
      keepUnusedDataFor: 0,
    }),
    exportQuotations: builder.mutation<ExportedFile, ExportParams<ListQuotationsParams>>({
      query: exportFileQuery<ListQuotationsParams>("/quotations/export"),
      invalidatesTags: ["AuditLog"],
    }),
    listQuotations: builder.query<
      Paginated<QuotationListItem>,
      ListQuotationsParams | void
    >({
      query: (params) => ({ url: "/quotations", params: params ?? undefined }),
      providesTags: (result) => [
        LIST,
        ...(result?.items.map(({ id }) => ({
          type: "Quotation" as const,
          id,
        })) ?? []),
      ],
    }),
    listDealQuotations: builder.query<DealQuotations, string>({
      query: (dealId) => `/deals/${dealId}/quotations`,
      providesTags: (result, _error, dealId) => [
        dealTag(dealId),
        ...(result?.items.map(({ id }) => ({
          type: "Quotation" as const,
          id,
        })) ?? []),
      ],
    }),
    getQuotation: builder.query<QuotationDetail, string>({
      query: (id) => `/quotations/${id}`,
      providesTags: (_result, _error, id) => [{ type: "Quotation", id }],
    }),
    /** Worked out by the server; nothing is stored. The editor never does this maths itself. */
    previewQuotationTotals: builder.query<
      QuotationTotals,
      PreviewQuotationTotalsRequest & {
        /** Only chooses the URL; it is not sent. Default QUOTATION. */
        document?: "QUOTATION" | "PROFORMA";
      }
    >({
      query: ({ document, ...body }) => ({
        url:
          document === "PROFORMA"
            ? "/proformas/preview-totals"
            : "/quotations/preview-totals",
        method: "POST",
        body,
      }),
      keepUnusedDataFor: 30,
    }),
    quotationSendOptions: builder.query<QuotationSendOptions, string>({
      query: (id) => `/quotations/${id}/send-options`,
      providesTags: (_result, _error, id) => [
        { type: "Quotation", id: `SEND-${id}` },
      ],
    }),
    /** No `templateId`: the default template. */
    createQuotation: builder.mutation<
      QuotationDetail,
      { dealId: string; templateId?: string }
    >({
      query: ({ dealId, templateId }) => ({
        url: `/deals/${dealId}/quotations`,
        method: "POST",
        body: templateId ? { templateId } : {},
      }),
      invalidatesTags: (_result, _error, { dealId }) => [
        LIST,
        dealTag(dealId),
        QUOTATIONS_SETTING,
        { type: "QuotationTemplate" as const, id: "LIST" },
        ...CATALOG_USAGE,
      ],
    }),
    /** Draft only. Replaces the introduction, scope and terms with the template's. */
    applyQuotationTemplate: builder.mutation<
      QuotationDetail,
      {
        id: string;
        dealId: string;
        /** The `updatedAt` last read (If-Match). */
        version: string;
        templateId: string;
      }
    >({
      query: ({ id, version, templateId }) => ({
        url: `/quotations/${id}/template`,
        method: "PUT",
        headers: ifMatch(version),
        body: { templateId },
      }),
      invalidatesTags: (_result, error, { id, dealId }) =>
        error
          ? []
          : [
              ...afterChange(id, dealId),
              { type: "BrandImage" as const, id: "LIST" },
              { type: "QuotationTemplate" as const, id: "LIST" },
            ],
    }),
    updateQuotation: builder.mutation<
      QuotationDetail,
      {
        id: string;
        dealId: string;
        /** The `updatedAt` last read (If-Match). */
        updatedAt: string;
        body: UpdateQuotationRequest;
      }
    >({
      query: ({ id, updatedAt, body }) => ({
        url: `/quotations/${id}`,
        method: "PATCH",
        headers: ifMatch(updatedAt),
        body,
      }),
      invalidatesTags: (_result, error, { id, dealId }) =>
        error ? [] : afterChange(id, dealId),
    }),
    deleteQuotation: builder.mutation<
      { id: string },
      { id: string; dealId: string }
    >({
      query: ({ id }) => ({
        url: `/quotations/${id}`,
        method: "DELETE",
        body: {},
      }),
      invalidatesTags: (_result, _error, { id, dealId }) =>
        afterChange(id, dealId),
    }),
    reviseQuotation: builder.mutation<
      QuotationDetail,
      { id: string; dealId: string }
    >({
      query: ({ id }) => ({
        url: `/quotations/${id}/revise`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (_result, _error, { id, dealId }) =>
        afterChange(id, dealId),
    }),
    sendQuotation: builder.mutation<
      QuotationDetail,
      {
        id: string;
        dealId: string;
        updatedAt: string;
        body: SendQuotationRequest;
      }
    >({
      query: ({ id, updatedAt, body }) => ({
        url: `/quotations/${id}/send`,
        method: "POST",
        headers: ifMatch(updatedAt),
        body,
      }),
      invalidatesTags: (_result, error, { id, dealId }) =>
        error ? [{ type: "Quotation" as const, id }] : afterSend(id, dealId),
    }),
    markQuotationSent: builder.mutation<
      QuotationDetail,
      { id: string; dealId: string; updatedAt: string }
    >({
      query: ({ id, updatedAt }) => ({
        url: `/quotations/${id}/mark-sent`,
        method: "POST",
        headers: ifMatch(updatedAt),
        body: {},
      }),
      invalidatesTags: (_result, error, { id, dealId }) =>
        error ? [{ type: "Quotation" as const, id }] : afterSend(id, dealId),
    }),
    /** Accept moves the deal to Awaiting Payment, so the deal reads refresh too. */
    decideQuotation: builder.mutation<
      QuotationDetail,
      { id: string; dealId: string } & DecideQuotationRequest
    >({
      query: ({ id, status, note }) => ({
        url: `/quotations/${id}/status`,
        method: "PATCH",
        body: { status, ...(note ? { note } : {}) },
      }),
      invalidatesTags: (_result, error, { id, dealId }) =>
        error
          ? []
          : [
              { type: "Quotation" as const, id },
              LIST,
              dealTag(dealId),
              { type: "Engagement" as const, id: `deal-${dealId}` },
              { type: "Deal" as const, id: dealId },
              { type: "Deal" as const, id: "LIST" },
              { type: "DealStageHistory" as const, id: dealId },
              { type: "Activity" as const, id: `DEALS:${dealId}` },
              "Dashboard" as const,
            ],
    }),
    /** Makes the online link, or replaces the active one (the old address stops working). */
    createQuotationLink: builder.mutation<
      QuotationDetail,
      { id: string; dealId: string }
    >({
      query: ({ id }) => ({
        url: `/quotations/${id}/link`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (_result, _error, { id, dealId }) =>
        afterLink(id, dealId),
    }),
    /** Idempotent. */
    turnOffQuotationLink: builder.mutation<
      QuotationDetail,
      { id: string; dealId: string }
    >({
      query: ({ id }) => ({ url: `/quotations/${id}/link`, method: "DELETE" }),
      invalidatesTags: (_result, _error, { id, dealId }) =>
        afterLink(id, dealId),
    }),
    /**
     * The paper copy of an acceptance staff recorded. The body is a `FormData` with one part
     * `file` and no Content-Type, so the browser adds the boundary. Start it with
     * `initiate(arg, { track: false })`: a `File` is not serializable. `progressKey` comes from
     * `registerUploadProgress`.
     */
    uploadSignedCopy: builder.mutation<
      QuotationDetail,
      { id: string; dealId: string; file: File; progressKey?: string }
    >({
      query: ({ id, file, progressKey }) => {
        const body = new FormData();
        body.append("file", file);
        return {
          url: `/quotations/${id}/signed-copy`,
          method: "POST",
          body,
          headers: progressKey
            ? { [UPLOAD_PROGRESS_HEADER]: progressKey }
            : undefined,
        };
      },
      invalidatesTags: (_result, _error, { id, dealId }) => [
        { type: "Quotation" as const, id },
        dealTag(dealId),
      ],
    }),
    /** The signed PDF (online) or the uploaded copy, as an object URL. Same use as `openQuotationPdf`. */
    openSignedCopy: builder.mutation<string, string>({
      query: (id) => ({
        url: `/quotations/${id}/signed-copy`,
        method: "GET",
        responseHandler: fileResponseHandler,
        cache: "no-store",
      }),
    }),
    /**
     * A mutation so nothing is cached: it returns an object URL for the PDF. Start it with
     * `initiate(arg, { track: false })` and revoke the URL when done.
     */
    openQuotationPdf: builder.mutation<string, string>({
      query: (id) => ({
        url: `/quotations/${id}/pdf`,
        method: "GET",
        responseHandler: fileResponseHandler,
        cache: "no-store",
      }),
    }),

    /** Needs QUOTATIONS configure. */
    getQuotationSettings: builder.query<QuotationSettings, void>({
      query: () => "/settings/quotations",
      providesTags: [QUOTATIONS_SETTING],
    }),
    saveQuotationSettings: builder.mutation<
      QuotationSettings,
      SaveQuotationSettingsRequest
    >({
      query: (body) => ({ url: "/settings/quotations", method: "PUT", body }),
      // Only on success: after a 409 the edits stay on screen until the admin presses Reload.
      invalidatesTags: (_result, error) => (error ? [] : [QUOTATIONS_SETTING]),
    }),
  }),
});

export const {
  useListQuotationsQuery,
  useListDealQuotationsQuery,
  useGetQuotationQuery,
  usePreviewQuotationTotalsQuery,
  useQuotationSendOptionsQuery,
  useCreateQuotationMutation,
  useApplyQuotationTemplateMutation,
  useUpdateQuotationMutation,
  useDeleteQuotationMutation,
  useReviseQuotationMutation,
  useSendQuotationMutation,
  useMarkQuotationSentMutation,
  useDecideQuotationMutation,
  useCreateQuotationLinkMutation,
  useTurnOffQuotationLinkMutation,
  useGetQuotationSettingsQuery,
  useSaveQuotationSettingsMutation,
} = quotationsApi;
