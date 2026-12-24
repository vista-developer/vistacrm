import { fileResponseHandler } from "@/lib/file-response";
import type { ThunkDispatch, UnknownAction } from "@reduxjs/toolkit";
import type { RootState } from "@/store";
import { baseApi } from "@/store/api/baseApi";
import { exportCountQuery, exportFileQuery } from "@/store/api/exportEndpoints";
import type { ExportCount, ExportCountParams, ExportParams, ExportedFile } from "@/types";
import type {
  CompanyBank,
  CreateProformaRequest,
  DealProformas,
  ListProformasParams,
  MarkProformaPaidRequest,
  Paginated,
  PeriodProformaSettings,
  ProformaDetail,
  ProformaListItem,
  ProformaSendOptions,
  ProformaSettings,
  SaveCompanyBankRequest,
  SavePeriodProformaSettingsRequest,
  SaveProformaSettingsRequest,
  SendProformaRequest,
  UpdateProformaLinkRequest,
  UpdateProformaRequest,
} from "@/types";

const LIST = { type: "Proforma", id: "LIST" } as const;
const PROFORMAS_SETTING = { type: "Setting", id: "PROFORMAS" } as const;
const PERIOD_PROFORMAS_SETTING = {
  type: "Setting",
  id: "PERIOD_PROFORMAS",
} as const;
const COMPANY_BANK_SETTING = { type: "Setting", id: "COMPANY_BANK" } as const;

const dealTag = (dealId: string) =>
  ({ type: "Proforma", id: `DEAL-${dealId}` }) as const;

/** The deal's client setup card and the Engagement tab show the first proforma. */
const engagementTag = (dealId: string) =>
  ({ type: "Engagement", id: `deal-${dealId}` }) as const;

/** The proforma lines are counted on the catalog lists ("on 2 proformas"). */
const CATALOG_USAGE = [
  { type: "Service", id: "LIST" } as const,
  { type: "ServicePackage", id: "LIST" } as const,
];

/** The source quotation's "Proforma" block (its first-payment line) follows every proforma write. */
function sourceQuotation(quotationId: string | null | undefined) {
  return quotationId ? [{ type: "Quotation" as const, id: quotationId }] : [];
}

/**
 * Every write that changes what a proforma holds. The send dialog's options (subject, message)
 * follow it. `quotationId` is the source quotation, when there is one.
 */
function afterChange(id: string, dealId: string, quotationId?: string | null) {
  return [
    { type: "Proforma" as const, id },
    { type: "Proforma" as const, id: `SEND-${id}` },
    LIST,
    dealTag(dealId),
    engagementTag(dealId),
    ...CATALOG_USAGE,
    ...sourceQuotation(quotationId),
  ];
}

/** The deal's timeline and the bell, which a send writes to. */
function afterSend(id: string, dealId: string, quotationId?: string | null) {
  return [
    { type: "Proforma" as const, id },
    { type: "Proforma" as const, id: `SEND-${id}` },
    LIST,
    dealTag(dealId),
    engagementTag(dealId),
    { type: "Activity" as const, id: `DEALS:${dealId}` },
    "Notification" as const,
    ...sourceQuotation(quotationId),
  ];
}

/** A paid mark (or clearing it) also moves the period, the setup, the client and the deal (feature 22). */
const AFTER_MARK = [
  "Engagement",
  "BillingCycle",
  "Client",
  "Deal",
  "DealStageHistory",
  "Account",
  "Dashboard",
  "ClientService",
  "ServiceCycle",
  { type: "Payment", id: "WAITING" },
] as const;

/** Cancel and paid-by-hand also change the source quotation's first-payment line. */
function afterState(id: string, dealId: string, quotationId: string | null) {
  return [
    { type: "Proforma" as const, id },
    LIST,
    dealTag(dealId),
    engagementTag(dealId),
    ...sourceQuotation(quotationId),
  ];
}

/** The link and the payment switch change the send options and the source quotation's block. */
function afterLink(id: string, dealId: string, quotationId: string | null) {
  return [
    { type: "Proforma" as const, id },
    { type: "Proforma" as const, id: `SEND-${id}` },
    dealTag(dealId),
    engagementTag(dealId),
    ...sourceQuotation(quotationId),
  ];
}

const ifMatch = (updatedAt: string) => ({ "If-Match": `"${updatedAt}"` });

/**
 * Shows the proforma the server answered with at once, so the page never offers an action that is
 * already done while the refetch is on its way. A failed write is left to the caller.
 */
async function showSaved(
  { id }: { id: string },
  {
    dispatch,
    queryFulfilled,
  }: {
    dispatch: ThunkDispatch<RootState, unknown, UnknownAction>;
    queryFulfilled: PromiseLike<{ data: ProformaDetail }>;
  },
) {
  try {
    const { data } = await queryFulfilled;
    dispatch(proformasApi.util.updateQueryData("getProforma", id, () => data));
  } catch {
    // The caller shows the error.
  }
}

export const proformasApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    exportProformasCount: builder.query<ExportCount, ExportCountParams<ListProformasParams>>({
      query: exportCountQuery<ListProformasParams>("/proformas/export/count"),
      providesTags: [{ type: "Proforma", id: "LIST" }],
      keepUnusedDataFor: 0,
    }),
    exportProformas: builder.mutation<ExportedFile, ExportParams<ListProformasParams>>({
      query: exportFileQuery<ListProformasParams>("/proformas/export"),
      invalidatesTags: ["AuditLog"],
    }),
    listProformas: builder.query<
      Paginated<ProformaListItem>,
      ListProformasParams | void
    >({
      query: (params) => ({ url: "/proformas", params: params ?? undefined }),
      providesTags: (result) => [
        LIST,
        ...(result?.items.map(({ id }) => ({
          type: "Proforma" as const,
          id,
        })) ?? []),
      ],
    }),
    listDealProformas: builder.query<DealProformas, string>({
      query: (dealId) => `/deals/${dealId}/proformas`,
      providesTags: (result, _error, dealId) => [
        dealTag(dealId),
        ...(result?.items.map(({ id }) => ({
          type: "Proforma" as const,
          id,
        })) ?? []),
      ],
    }),
    getProforma: builder.query<ProformaDetail, string>({
      query: (id) => `/proformas/${id}`,
      providesTags: (_result, _error, id) => [{ type: "Proforma", id }],
    }),
    proformaSendOptions: builder.query<ProformaSendOptions, string>({
      query: (id) => `/proformas/${id}/send-options`,
      providesTags: (_result, _error, id) => [
        { type: "Proforma", id: `SEND-${id}` },
      ],
    }),
    createProforma: builder.mutation<
      ProformaDetail,
      { dealId: string; body: CreateProformaRequest }
    >({
      query: ({ dealId, body }) => ({
        url: `/deals/${dealId}/proformas`,
        method: "POST",
        body,
      }),
      invalidatesTags: (result, _error, { dealId }) => [
        LIST,
        dealTag(dealId),
        engagementTag(dealId),
        PROFORMAS_SETTING,
        // A later-period proforma joins its billing period.
        "BillingCycle" as const,
        ...CATALOG_USAGE,
        ...sourceQuotation(result?.quotation?.id),
      ],
    }),
    updateProforma: builder.mutation<
      ProformaDetail,
      {
        id: string;
        dealId: string;
        /** The `updatedAt` last read (If-Match). */
        updatedAt: string;
        body: UpdateProformaRequest;
      }
    >({
      query: ({ id, updatedAt, body }) => ({
        url: `/proformas/${id}`,
        method: "PATCH",
        headers: ifMatch(updatedAt),
        body,
      }),
      onQueryStarted: showSaved,
      invalidatesTags: (result, error, { id, dealId }) =>
        error ? [] : afterChange(id, dealId, result?.quotation?.id),
    }),
    deleteProforma: builder.mutation<
      { id: string },
      { id: string; dealId: string; quotationId: string | null }
    >({
      query: ({ id }) => ({
        url: `/proformas/${id}`,
        method: "DELETE",
        body: {},
      }),
      invalidatesTags: (_result, error, { id, dealId, quotationId }) =>
        error ? [] : afterChange(id, dealId, quotationId),
    }),
    sendProforma: builder.mutation<
      ProformaDetail,
      {
        id: string;
        dealId: string;
        updatedAt: string;
        body: SendProformaRequest;
      }
    >({
      query: ({ id, updatedAt, body }) => ({
        url: `/proformas/${id}/send`,
        method: "POST",
        headers: ifMatch(updatedAt),
        body,
      }),
      onQueryStarted: showSaved,
      invalidatesTags: (result, error, { id, dealId }) =>
        error
          ? [{ type: "Proforma" as const, id }]
          : afterSend(id, dealId, result?.quotation?.id),
    }),
    markProformaSent: builder.mutation<
      ProformaDetail,
      { id: string; dealId: string; updatedAt: string }
    >({
      query: ({ id, updatedAt }) => ({
        url: `/proformas/${id}/mark-sent`,
        method: "POST",
        headers: ifMatch(updatedAt),
        body: {},
      }),
      onQueryStarted: showSaved,
      invalidatesTags: (result, error, { id, dealId }) =>
        error
          ? [{ type: "Proforma" as const, id }]
          : afterSend(id, dealId, result?.quotation?.id),
    }),
    cancelProforma: builder.mutation<
      ProformaDetail,
      { id: string; dealId: string; quotationId: string | null }
    >({
      query: ({ id }) => ({
        url: `/proformas/${id}/cancel`,
        method: "POST",
        body: {},
      }),
      onQueryStarted: showSaved,
      invalidatesTags: (_result, error, { id, dealId, quotationId }) =>
        error ? [] : afterState(id, dealId, quotationId),
    }),
    markProformaPaid: builder.mutation<
      ProformaDetail,
      {
        id: string;
        dealId: string;
        quotationId: string | null;
        body: MarkProformaPaidRequest;
      }
    >({
      query: ({ id, body }) => ({
        url: `/proformas/${id}/paid-by-hand`,
        method: "POST",
        body,
      }),
      onQueryStarted: showSaved,
      invalidatesTags: (_result, error, { id, dealId, quotationId }) =>
        error ? [] : [...afterState(id, dealId, quotationId), ...AFTER_MARK],
    }),
    clearProformaPaid: builder.mutation<
      ProformaDetail,
      { id: string; dealId: string; quotationId: string | null }
    >({
      query: ({ id }) => ({
        url: `/proformas/${id}/paid-by-hand`,
        method: "DELETE",
        body: {},
      }),
      onQueryStarted: showSaved,
      invalidatesTags: (_result, error, { id, dealId, quotationId }) =>
        error ? [] : [...afterState(id, dealId, quotationId), ...AFTER_MARK],
    }),
    /** Makes the online link of a sent proforma, or replaces the active one (the old address stops working). */
    createProformaLink: builder.mutation<
      ProformaDetail,
      { id: string; dealId: string; quotationId: string | null }
    >({
      query: ({ id }) => ({
        url: `/proformas/${id}/link`,
        method: "POST",
        body: {},
      }),
      onQueryStarted: showSaved,
      invalidatesTags: (_result, error, { id, dealId, quotationId }) =>
        error ? [] : afterLink(id, dealId, quotationId),
    }),
    /** Turns online payment on or off for the active link. */
    updateProformaLink: builder.mutation<
      ProformaDetail,
      {
        id: string;
        dealId: string;
        quotationId: string | null;
        body: UpdateProformaLinkRequest;
      }
    >({
      query: ({ id, body }) => ({
        url: `/proformas/${id}/link`,
        method: "PATCH",
        body,
      }),
      onQueryStarted: showSaved,
      invalidatesTags: (_result, error, { id, dealId, quotationId }) =>
        error ? [] : afterLink(id, dealId, quotationId),
    }),
    /** Safe to repeat. */
    turnOffProformaLink: builder.mutation<
      ProformaDetail,
      { id: string; dealId: string; quotationId: string | null }
    >({
      query: ({ id }) => ({ url: `/proformas/${id}/link`, method: "DELETE" }),
      onQueryStarted: showSaved,
      invalidatesTags: (_result, error, { id, dealId, quotationId }) =>
        error ? [] : afterLink(id, dealId, quotationId),
    }),
    /**
     * A mutation so nothing is cached: it returns an object URL for the PDF. Start it with
     * `initiate(arg, { track: false })` and revoke the URL when done.
     */
    openProformaPdf: builder.mutation<string, string>({
      query: (id) => ({
        url: `/proformas/${id}/pdf`,
        method: "GET",
        responseHandler: fileResponseHandler,
        cache: "no-store",
      }),
    }),

    /** Needs PROFORMAS configure. */
    getProformaSettings: builder.query<ProformaSettings, void>({
      query: () => "/settings/proformas",
      providesTags: [PROFORMAS_SETTING],
    }),
    saveProformaSettings: builder.mutation<
      ProformaSettings,
      SaveProformaSettingsRequest
    >({
      query: (body) => ({ url: "/settings/proformas", method: "PUT", body }),
      // Only on success: after a 409 the edits stay on screen until the admin presses Reload.
      invalidatesTags: (_result, error) => (error ? [] : [PROFORMAS_SETTING]),
    }),
    /** The automatic proformas for later periods. Needs PROFORMAS configure. */
    getPeriodProformaSettings: builder.query<PeriodProformaSettings, void>({
      query: () => "/settings/period-proformas",
      providesTags: [PERIOD_PROFORMAS_SETTING],
    }),
    savePeriodProformaSettings: builder.mutation<
      PeriodProformaSettings,
      SavePeriodProformaSettingsRequest
    >({
      query: (body) => ({
        url: "/settings/period-proformas",
        method: "PUT",
        body,
      }),
      // Only on success, as the other settings: after a 409 the edits stay until Reload.
      invalidatesTags: (_result, error) =>
        error ? [] : [PERIOD_PROFORMAS_SETTING],
    }),
    /** Needs SETTINGS configure. */
    getCompanyBank: builder.query<CompanyBank, void>({
      query: () => "/settings/company-bank",
      providesTags: [COMPANY_BANK_SETTING],
    }),
    saveCompanyBank: builder.mutation<CompanyBank, SaveCompanyBankRequest>({
      query: (body) => ({ url: "/settings/company-bank", method: "PUT", body }),
      invalidatesTags: (_result, error) =>
        error ? [] : [COMPANY_BANK_SETTING, "Proforma" as const],
    }),
  }),
});

export const {
  useListProformasQuery,
  useListDealProformasQuery,
  useGetProformaQuery,
  useProformaSendOptionsQuery,
  useCreateProformaMutation,
  useUpdateProformaMutation,
  useDeleteProformaMutation,
  useSendProformaMutation,
  useMarkProformaSentMutation,
  useCancelProformaMutation,
  useMarkProformaPaidMutation,
  useClearProformaPaidMutation,
  useCreateProformaLinkMutation,
  useUpdateProformaLinkMutation,
  useTurnOffProformaLinkMutation,
  useGetProformaSettingsQuery,
  useSaveProformaSettingsMutation,
  useGetPeriodProformaSettingsQuery,
  useSavePeriodProformaSettingsMutation,
  useGetCompanyBankQuery,
  useSaveCompanyBankMutation,
} = proformasApi;
