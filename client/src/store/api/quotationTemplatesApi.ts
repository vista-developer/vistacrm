import { fileResponseHandler } from "@/lib/file-response";
import { baseApi } from "@/store/api/baseApi";
import type {
  ListQuotationTemplatesParams,
  Paginated,
  PreviewQuotationTemplateRequest,
  QuotationTemplateDetail,
  QuotationTemplateListItem,
  QuotationTemplateOption,
  UpdateQuotationTemplateRequest,
} from "@/types";

const LIST = { type: "QuotationTemplate", id: "LIST" } as const;
const OPTIONS = { type: "QuotationTemplate", id: "OPTIONS" } as const;
/** A template's images show how many templates use them. */
const IMAGE_USAGE = { type: "BrandImage", id: "LIST" } as const;

const ifMatch = (version: string) => ({ "If-Match": `"${version}"` });
const one = (id: string) => ({ type: "QuotationTemplate" as const, id });

export const quotationTemplatesApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    /** Needs QUOTATIONS configure. */
    listQuotationTemplates: builder.query<
      Paginated<QuotationTemplateListItem>,
      ListQuotationTemplatesParams | void
    >({
      query: (params) => ({
        url: "/quotation-templates",
        params: params ?? undefined,
      }),
      providesTags: (result) => [
        LIST,
        ...(result?.items.map(({ id }) => one(id)) ?? []),
      ],
    }),
    /** Active templates for the pickers. Needs only QUOTATIONS create. */
    quotationTemplateOptions: builder.query<QuotationTemplateOption[], void>({
      query: () => "/quotation-templates/options",
      providesTags: [OPTIONS],
    }),
    getQuotationTemplate: builder.query<QuotationTemplateDetail, string>({
      query: (id) => `/quotation-templates/${id}`,
      providesTags: (_result, _error, id) => [one(id)],
    }),
    createQuotationTemplate: builder.mutation<
      QuotationTemplateDetail,
      { name: string; description: string | null }
    >({
      query: (body) => ({ url: "/quotation-templates", method: "POST", body }),
      invalidatesTags: (_result, error) => (error ? [] : [LIST, OPTIONS]),
    }),
    duplicateQuotationTemplate: builder.mutation<
      QuotationTemplateDetail,
      { id: string; name: string }
    >({
      query: ({ id, name }) => ({
        url: `/quotation-templates/${id}/duplicate`,
        method: "POST",
        body: { name },
      }),
      invalidatesTags: (_result, error) =>
        error ? [] : [LIST, OPTIONS, IMAGE_USAGE],
    }),
    updateQuotationTemplate: builder.mutation<
      QuotationTemplateDetail,
      {
        id: string;
        /** The `updatedAt` last read (If-Match). */
        version: string;
        body: UpdateQuotationTemplateRequest;
      }
    >({
      query: ({ id, version, body }) => ({
        url: `/quotation-templates/${id}`,
        method: "PATCH",
        headers: ifMatch(version),
        body,
      }),
      invalidatesTags: (_result, error, { id }) =>
        error ? [] : [one(id), LIST, OPTIONS, IMAGE_USAGE],
    }),
    makeDefaultQuotationTemplate: builder.mutation<
      QuotationTemplateDetail,
      { id: string; version: string }
    >({
      query: ({ id, version }) => ({
        url: `/quotation-templates/${id}/make-default`,
        method: "POST",
        headers: ifMatch(version),
        body: {},
      }),
      // The old default changes too, so every template read is refreshed.
      invalidatesTags: (_result, error) =>
        error ? [] : ["QuotationTemplate" as const],
    }),
    archiveQuotationTemplate: builder.mutation<
      QuotationTemplateDetail,
      { id: string; version: string }
    >({
      query: ({ id, version }) => ({
        url: `/quotation-templates/${id}/archive`,
        method: "POST",
        headers: ifMatch(version),
        body: {},
      }),
      invalidatesTags: (_result, error, { id }) =>
        error ? [] : [one(id), LIST, OPTIONS],
    }),
    unarchiveQuotationTemplate: builder.mutation<
      QuotationTemplateDetail,
      { id: string; version: string }
    >({
      query: ({ id, version }) => ({
        url: `/quotation-templates/${id}/unarchive`,
        method: "POST",
        headers: ifMatch(version),
        body: {},
      }),
      invalidatesTags: (_result, error, { id }) =>
        error ? [] : [one(id), LIST, OPTIONS],
    }),
    /**
     * A mutation so nothing is cached: it returns an object URL for the sample PDF. Start it with
     * `initiate(arg, { track: false })`; the caller revokes the URL.
     */
    previewQuotationTemplate: builder.mutation<
      string,
      PreviewQuotationTemplateRequest
    >({
      query: (body) => ({
        url: "/quotation-templates/preview",
        method: "POST",
        body,
        responseHandler: fileResponseHandler,
        cache: "no-store",
      }),
    }),
  }),
});

export const {
  useListQuotationTemplatesQuery,
  useQuotationTemplateOptionsQuery,
  useGetQuotationTemplateQuery,
  useCreateQuotationTemplateMutation,
  useDuplicateQuotationTemplateMutation,
  useUpdateQuotationTemplateMutation,
  useMakeDefaultQuotationTemplateMutation,
  useArchiveQuotationTemplateMutation,
  useUnarchiveQuotationTemplateMutation,
} = quotationTemplatesApi;
