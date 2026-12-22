import { baseApi } from "@/store/api/baseApi";
import type {
  DealEngagement,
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
    { type: "Contact" as const, id: "LIST" },
  ];
}

export const billingApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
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
  useOnboardClientMutation,
  useUpdateEngagementMutation,
  useCancelEngagementMutation,
} = billingApi;
