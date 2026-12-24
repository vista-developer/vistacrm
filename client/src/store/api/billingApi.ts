import { fileResponseHandler } from "@/lib/file-response";
import { UPLOAD_PROGRESS_HEADER } from "@/lib/upload-fetch";
import { baseApi } from "@/store/api/baseApi";
import { exportCountQuery, exportFileQuery } from "@/store/api/exportEndpoints";
import type { ExportCount, ExportCountParams, ExportParams, ExportedFile } from "@/types";
import type {
  AttachPaymentRequest,
  BillingCycleDetail,
  BillingCycleRow,
  DealEngagement,
  ListBillingCyclesParams,
  ListPaymentsParams,
  ListTaxInvoicesParams,
  Paginated,
  PaymentFilterParams,
  PaymentListRow,
  PaymentsSummary,
  ReceivablesSummary,
  ReceivablesSummaryParams,
  RecordPaymentRequest,
  SendTaxInvoiceRequest,
  TaxInvoiceFilterParams,
  TaxInvoiceListRow,
  TaxInvoiceSendOptions,
  TaxInvoicesSummary,
  VoidRequest,
  WaitingPayment,
  EngagementDetail,
  EngagementSummary,
  OnboardClientRequest,
  OnboardingStart,
  UpdateEngagementRequest,
} from "@/types";

const dealTag = (dealId: string) =>
  ({ type: "Engagement", id: `deal-${dealId}` }) as const;

const ifMatch = (updatedAt: string) => ({ "If-Match": `"${updatedAt}"` });

/** What a new, changed or cancelled setup touches: the deal card, clients, contacts, proformas. */
function afterSetup(dealId: string, accountId: string) {
  return [
    dealTag(dealId),
    { type: "Engagement" as const, id: "LIST" },
    { type: "Engagement" as const, id: `ACCOUNT-${accountId}` },
    { type: "Client" as const, id: "LIST" },
    { type: "Client" as const, id: accountId },
    { type: "ClientService" as const, id: "LIST" },
    { type: "Contact" as const, id: "LIST" },
  ];
}

const CYCLE_LIST = { type: "BillingCycle", id: "LIST" } as const;
const CYCLE_SUMMARY = { type: "BillingCycle", id: "SUMMARY" } as const;
const PAYMENT_LIST = { type: "Payment", id: "LIST" } as const;
const WAITING = { type: "Payment", id: "WAITING" } as const;
const TAX_INVOICE_LIST = { type: "TaxInvoice", id: "LIST" } as const;

/**
 * Money recorded or removed changes the period, the setup (Active), the client and company status,
 * the deal (Won and its history), the proformas and the dashboard. Whole types are invalidated: the
 * ids involved are not all known to the caller.
 */
const AFTER_MONEY = [
  "BillingCycle",
  "Engagement",
  "Client",
  "Deal",
  "DealStageHistory",
  "Account",
  "Proforma",
  "Dashboard",
  "ClientService",
  "ServiceCycle",
  WAITING,
] as const;

/** The period's own tags: its detail, its payments and its tax invoices. */
const cycleTags = (id: string) => [
  { type: "BillingCycle" as const, id },
  { type: "Payment" as const, id: `CYCLE-${id}` },
  { type: "TaxInvoice" as const, id: `CYCLE-${id}` },
];

/** Starts a mutation that sends a file with upload progress. */
function fileForm(file: File, fields: Record<string, string> = {}): FormData {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.append(name, value);
  body.append("file", file);
  return body;
}

const progressHeader = (progressKey: string | undefined) =>
  progressKey ? { [UPLOAD_PROGRESS_HEADER]: progressKey } : undefined;

export const billingApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    exportBillingCyclesCount: builder.query<ExportCount, ExportCountParams<ListBillingCyclesParams>>({
      query: exportCountQuery<ListBillingCyclesParams>("/billing-cycles/export/count"),
      providesTags: [{ type: "BillingCycle", id: "LIST" }],
      keepUnusedDataFor: 0,
    }),
    exportBillingCycles: builder.mutation<ExportedFile, ExportParams<ListBillingCyclesParams>>({
      query: exportFileQuery<ListBillingCyclesParams>("/billing-cycles/export"),
      invalidatesTags: ["AuditLog"],
    }),
    exportPaymentsCount: builder.query<ExportCount, ExportCountParams<ListPaymentsParams>>({
      query: exportCountQuery<ListPaymentsParams>("/payments/export/count"),
      providesTags: [{ type: "Payment", id: "LIST" }],
      keepUnusedDataFor: 0,
    }),
    exportPayments: builder.mutation<ExportedFile, ExportParams<ListPaymentsParams>>({
      query: exportFileQuery<ListPaymentsParams>("/payments/export"),
      invalidatesTags: ["AuditLog"],
    }),
    exportTaxInvoicesCount: builder.query<ExportCount, ExportCountParams<ListTaxInvoicesParams>>({
      query: exportCountQuery<ListTaxInvoicesParams>("/tax-invoices/export/count"),
      providesTags: [{ type: "TaxInvoice", id: "LIST" }],
      keepUnusedDataFor: 0,
    }),
    exportTaxInvoices: builder.mutation<ExportedFile, ExportParams<ListTaxInvoicesParams>>({
      query: exportFileQuery<ListTaxInvoicesParams>("/tax-invoices/export"),
      invalidatesTags: ["AuditLog"],
    }),
    getOnboardingStart: builder.query<OnboardingStart, string>({
      query: (dealId) => `/deals/${dealId}/onboarding`,
      providesTags: (_result, _error, dealId) => [dealTag(dealId)],
    }),
    getDealEngagement: builder.query<DealEngagement, string>({
      query: (dealId) => `/deals/${dealId}/engagement`,
      providesTags: (result, _error, dealId) => [
        dealTag(dealId),
        ...(result?.engagement
          ? [{ type: "Engagement" as const, id: result.engagement.id }]
          : []),
      ],
    }),
    getEngagement: builder.query<EngagementDetail, string>({
      query: (id) => `/engagements/${id}`,
      providesTags: (_result, _error, id) => [{ type: "Engagement", id }],
    }),
    listBillingCycles: builder.query<
      Paginated<BillingCycleRow>,
      ListBillingCyclesParams | void
    >({
      query: (params) => ({
        url: "/billing-cycles",
        params: params ?? undefined,
      }),
      providesTags: (result) => [
        CYCLE_LIST,
        ...(result?.items.map(({ id }) => ({
          type: "BillingCycle" as const,
          id,
        })) ?? []),
      ],
    }),
    /**
     * Money received (live, non-test payments) by the date it arrived. Also tagged as billing
     * periods, so recording or voiding a payment refreshes it.
     */
    listPayments: builder.query<Paginated<PaymentListRow>, ListPaymentsParams>({
      query: (params) => ({ url: "/payments", params }),
      providesTags: [PAYMENT_LIST, CYCLE_LIST],
    }),
    getPaymentsSummary: builder.query<PaymentsSummary, PaymentFilterParams>({
      query: (params) => ({ url: "/payments/summary", params }),
      providesTags: [PAYMENT_LIST, CYCLE_LIST],
    }),
    /**
     * Live tax invoices by the day they were issued. Also tagged as billing periods, so attaching
     * or voiding an invoice refreshes it.
     */
    listTaxInvoices: builder.query<
      Paginated<TaxInvoiceListRow>,
      ListTaxInvoicesParams
    >({
      query: (params) => ({ url: "/tax-invoices", params }),
      providesTags: [TAX_INVOICE_LIST, CYCLE_LIST],
    }),
    getTaxInvoicesSummary: builder.query<
      TaxInvoicesSummary,
      TaxInvoiceFilterParams
    >({
      query: (params) => ({ url: "/tax-invoices/summary", params }),
      providesTags: [TAX_INVOICE_LIST, CYCLE_LIST],
    }),
    getReceivablesSummary: builder.query<
      ReceivablesSummary,
      ReceivablesSummaryParams | void
    >({
      query: (params) => ({
        url: "/billing-cycles/summary",
        params: params ?? undefined,
      }),
      providesTags: [CYCLE_SUMMARY],
    }),
    getBillingCycle: builder.query<BillingCycleDetail, string>({
      query: (id) => `/billing-cycles/${id}`,
      providesTags: (_result, _error, id) => cycleTags(id),
    }),
    listWaitingPayments: builder.query<
      Paginated<WaitingPayment>,
      { page?: number; limit?: number } | void
    >({
      query: (params) => ({
        url: "/payments/waiting",
        params: params ?? undefined,
      }),
      providesTags: [WAITING],
    }),
    /**
     * One request: JSON, or multipart with the optional proof as the `file` part. With a file,
     * start it with `initiate(arg, { track: false })` (a File is not serializable).
     */
    recordPayment: builder.mutation<
      BillingCycleDetail,
      {
        cycleId: string;
        body: RecordPaymentRequest;
        file?: File;
        progressKey?: string;
      }
    >({
      query: ({ cycleId, body, file, progressKey }) => ({
        url: `/billing-cycles/${cycleId}/payments`,
        method: "POST",
        body: file ? fileForm(file, { ...body }) : body,
        headers: file ? progressHeader(progressKey) : undefined,
      }),
      invalidatesTags: (_result, error) => (error ? [] : [...AFTER_MONEY]),
    }),
    voidPayment: builder.mutation<
      BillingCycleDetail | { waiting: true },
      { id: string; body: VoidRequest }
    >({
      query: ({ id, body }) => ({
        url: `/payments/${id}/void`,
        method: "POST",
        body,
      }),
      invalidatesTags: (_result, error) => (error ? [] : [...AFTER_MONEY]),
    }),
    attachPayment: builder.mutation<
      BillingCycleDetail,
      { id: string; body: AttachPaymentRequest }
    >({
      query: ({ id, body }) => ({
        url: `/payments/${id}/attach`,
        method: "POST",
        body,
      }),
      invalidatesTags: (_result, error) => (error ? [] : [...AFTER_MONEY]),
    }),
    /** Start with `initiate(arg, { track: false })`. The total is worked out by the server. */
    attachTaxInvoice: builder.mutation<
      BillingCycleDetail,
      {
        cycleId: string;
        file: File;
        invoiceNumber: string;
        issueDate: string;
        subtotal: string;
        vatAmount: string;
        progressKey?: string;
      }
    >({
      query: ({ cycleId, file, progressKey, ...fields }) => ({
        url: `/billing-cycles/${cycleId}/tax-invoices`,
        method: "POST",
        body: fileForm(file, fields),
        headers: progressHeader(progressKey),
      }),
      invalidatesTags: (_result, error, { cycleId }) =>
        error
          ? []
          : [...cycleTags(cycleId), CYCLE_LIST, TAX_INVOICE_LIST, "Dashboard" as const],
    }),
    getTaxInvoiceSendOptions: builder.query<TaxInvoiceSendOptions, string>({
      query: (id) => `/tax-invoices/${id}/send-options`,
      providesTags: (_result, _error, id) => [{ type: "TaxInvoice", id }],
    }),
    sendTaxInvoice: builder.mutation<
      BillingCycleDetail,
      { id: string; cycleId: string; body: SendTaxInvoiceRequest }
    >({
      query: ({ id, body }) => ({
        url: `/tax-invoices/${id}/send`,
        method: "POST",
        body,
      }),
      invalidatesTags: (_result, error, { id, cycleId }) =>
        error
          ? []
          : [
              ...cycleTags(cycleId),
              { type: "TaxInvoice" as const, id },
              "Activity" as const,
            ],
    }),
    voidTaxInvoice: builder.mutation<
      BillingCycleDetail,
      { id: string; cycleId: string; body: VoidRequest }
    >({
      query: ({ id, body }) => ({
        url: `/tax-invoices/${id}/void`,
        method: "POST",
        body,
      }),
      invalidatesTags: (_result, error, { cycleId }) =>
        error
          ? []
          : [...cycleTags(cycleId), CYCLE_LIST, TAX_INVOICE_LIST, "Dashboard" as const],
    }),
    /**
     * A mutation so nothing is cached: it returns an object URL for the file. Start it with
     * `initiate(arg, { track: false })` and revoke the URL when done.
     */
    openTaxInvoiceFile: builder.mutation<string, string>({
      query: (id) => ({
        url: `/tax-invoices/${id}/file`,
        method: "GET",
        responseHandler: fileResponseHandler,
        cache: "no-store",
      }),
    }),
    openPaymentProof: builder.mutation<string, string>({
      query: (id) => ({
        url: `/payments/${id}/proof`,
        method: "GET",
        responseHandler: fileResponseHandler,
        cache: "no-store",
      }),
    }),
    onboardClient: builder.mutation<
      EngagementDetail,
      { dealId: string; body: OnboardClientRequest }
    >({
      query: ({ dealId, body }) => ({
        url: `/deals/${dealId}/engagement`,
        method: "POST",
        body,
      }),
      // The deal card turns at once; the refetch below confirms it (the dev database is slow).
      onQueryStarted: async ({ dealId }, { dispatch, queryFulfilled }) => {
        try {
          const { data } = await queryFulfilled;
          const engagement: EngagementSummary = {
            id: data.id,
            status: data.status,
            activatedAt: data.activatedAt,
            billingInterval: data.billingInterval,
            startDate: data.startDate,
            endDate: data.endDate,
            currency: data.currency,
            amount: data.amount,
            deal: data.deal,
          };
          dispatch(
            billingApi.util.upsertQueryData("getDealEngagement", dealId, {
              engagement,
              canStart: false,
              blocker: "ALREADY_SET_UP",
            }),
          );
          dispatch(
            billingApi.util.upsertQueryData("getEngagement", data.id, data),
          );
        } catch {
          // The form shows the error.
        }
      },
      invalidatesTags: (result, error, { dealId }) =>
        error
          ? []
          : [
              ...afterSetup(dealId, result?.account.id ?? ""),
              { type: "Deal" as const, id: dealId },
              { type: "Proforma" as const, id: "LIST" },
              { type: "Proforma" as const, id: `DEAL-${dealId}` },
              "BillingCycle" as const,
              WAITING,
              "DealStageHistory" as const,
              ...(result
                ? [{ type: "Account" as const, id: result.account.id }]
                : []),
            ],
    }),
    updateEngagement: builder.mutation<
      EngagementDetail,
      {
        id: string;
        dealId: string;
        /** The `updatedAt` last read (If-Match). */
        version: string;
        body: UpdateEngagementRequest;
      }
    >({
      query: ({ id, version, body }) => ({
        url: `/engagements/${id}`,
        method: "PATCH",
        headers: ifMatch(version),
        body,
      }),
      // The server's answer goes into the cache at once.
      onQueryStarted: async ({ id }, { dispatch, queryFulfilled }) => {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            billingApi.util.updateQueryData("getEngagement", id, () => data),
          );
        } catch {
          // The caller shows the error.
        }
      },
      invalidatesTags: (result, error, { id, dealId }) =>
        error
          ? []
          : [
              { type: "Engagement" as const, id },
              ...afterSetup(dealId, result?.account.id ?? ""),
              { type: "Proforma" as const, id: "LIST" },
            ],
    }),
    cancelEngagement: builder.mutation<
      { id: string },
      { id: string; dealId: string; accountId: string; version: string }
    >({
      query: ({ id, version }) => ({
        url: `/engagements/${id}`,
        method: "DELETE",
        headers: ifMatch(version),
      }),
      invalidatesTags: (_result, error, { id, dealId, accountId }) =>
        error
          ? []
          : [
              { type: "Engagement" as const, id },
              ...afterSetup(dealId, accountId),
              { type: "Deal" as const, id: dealId },
              { type: "Proforma" as const, id: "LIST" },
              { type: "Proforma" as const, id: `DEAL-${dealId}` },
              { type: "Account" as const, id: accountId },
            ],
    }),
  }),
});

export const {
  useGetOnboardingStartQuery,
  useGetDealEngagementQuery,
  useGetEngagementQuery,
  useListBillingCyclesQuery,
  useListPaymentsQuery,
  useGetPaymentsSummaryQuery,
  useListTaxInvoicesQuery,
  useGetTaxInvoicesSummaryQuery,
  useGetReceivablesSummaryQuery,
  useGetBillingCycleQuery,
  useListWaitingPaymentsQuery,
  useRecordPaymentMutation,
  useVoidPaymentMutation,
  useAttachPaymentMutation,
  useGetTaxInvoiceSendOptionsQuery,
  useSendTaxInvoiceMutation,
  useVoidTaxInvoiceMutation,
  useOnboardClientMutation,
  useUpdateEngagementMutation,
  useCancelEngagementMutation,
} = billingApi;
