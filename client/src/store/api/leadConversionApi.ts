import { baseApi } from "@/store/api/baseApi";
import { leadsApi } from "@/store/api/leadsApi";
import type {
  ConversionRef,
  LeadDetail,
  NewDealRequest,
  Paginated,
  UndoPreview,
  UndoResult,
} from "@/types";

export type UndoConversionRequest = {
  id: string;
  /** From the preview; the server refuses another conversion. */
  convertedAt: string;
  deleteAccount: boolean;
  deleteContact: boolean;
  deleteDeal: boolean;
};

export type ConversionTarget = {
  entity: "ACCOUNTS" | "CONTACTS" | "DEALS";
  id: string;
};

export type ConvertLeadRequest = { id: string } & (
  { accountId: string } | { newAccount: { name: string; website?: string } }
) &
  (
    | { contactId: string }
    | {
        newContact: {
          firstName: string;
          lastName?: string;
          email?: string;
          phone?: string;
          jobTitle?: string;
        };
      }
  ) & {
    /** The lead's deal, always created in the same step. */
    newDeal: NewDealRequest;
  };

const CONVERSIONS = { type: "Lead", id: "CONVERSIONS" } as const;

export const leadConversionApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listLeadConversions: builder.query<
      Paginated<ConversionRef>,
      ConversionTarget & { page?: number }
    >({
      query: (params) => ({ url: "/lead-conversions", params }),
      providesTags: [CONVERSIONS],
    }),
    convertLead: builder.mutation<LeadDetail, ConvertLeadRequest>({
      query: ({ id, ...body }) => ({
        url: `/leads/${id}/convert`,
        method: "POST",
        body,
      }),
      async onQueryStarted({ id }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(leadsApi.util.updateQueryData("getLead", id, () => data));
        } catch {
          // The dialog displays the error and keeps the selections.
        }
      },
      // A failure (for example a 409) refreshes the lead; the dialog stays mounted and keeps its state.
      invalidatesTags: (result, _error, arg) => {
        const { id } = arg;
        // A deal in the request means currencies were checked, so the list may have changed.
        const currency =
          "newDeal" in arg && arg.newDeal
            ? [{ type: "Setting", id: "CURRENCY" } as const]
            : [];
        // A picked service or package gains a deal (the usage counts in the catalog lists).
        const linked =
          "newDeal" in arg &&
          arg.newDeal &&
          (arg.newDeal.serviceId || arg.newDeal.packageId)
            ? [
                { type: "Service", id: "LIST" } as const,
                { type: "ServicePackage", id: "LIST" } as const,
              ]
            : [];
        return result
          ? [
              { type: "Lead", id },
              "Activity",
              "Attachment",
              { type: "Lead", id: "LIST" },
              { type: "Lead", id: "DUPLICATES" },
              CONVERSIONS,
              "Account",
              "Contact",
              "Deal",
              "FollowUp",
              { type: "User", id: "OWNED" },
              ...currency,
              ...linked,
            ]
          : [{ type: "Lead", id }, ...currency];
      },
    }),
    // No tags and no caching: a finished undo must not refetch this into a 409.
    getUndoPreview: builder.query<UndoPreview, string>({
      query: (id) => `/leads/${id}/undo-conversion`,
      keepUnusedDataFor: 0,
    }),
    undoConversion: builder.mutation<UndoResult, UndoConversionRequest>({
      query: ({ id, ...body }) => ({
        url: `/leads/${id}/undo-conversion`,
        method: "POST",
        body,
      }),
      async onQueryStarted({ id }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            leadsApi.util.updateQueryData("getLead", id, () => data.lead),
          );
        } catch {
          // The dialog displays the error.
        }
      },
      // Also on an error: the undo may have been saved although the answer was lost.
      invalidatesTags: (_result, _error, { id }) => [
        { type: "Lead", id },
        "Activity",
        "Attachment",
        { type: "Lead", id: "LIST" },
        { type: "Lead", id: "DUPLICATES" },
        CONVERSIONS,
        "Account",
        "Contact",
        "Deal",
        "DealStageHistory",
        "FollowUp",
        "Tag",
        { type: "User", id: "OWNED" },
        // A deleted deal no longer counts as using its service or package.
        { type: "Service", id: "LIST" },
        { type: "ServicePackage", id: "LIST" },
      ],
    }),
  }),
});

export const {
  useConvertLeadMutation,
  useListLeadConversionsQuery,
  useGetUndoPreviewQuery,
  useUndoConversionMutation,
} = leadConversionApi;
