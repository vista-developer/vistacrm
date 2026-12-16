import { baseApi } from "@/store/api/baseApi";
import { leadsApi } from "@/store/api/leadsApi";
import type {
  ConversionRef,
  LeadDetail,
  NewDealRequest,
  Paginated,
} from "@/types";

export type ConversionTarget = { entity: "ACCOUNTS" | "CONTACTS" | "DEALS"; id: string };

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
    /** Creates the lead's deal in the same step. Left out: the request is as before. */
    newDeal?: NewDealRequest;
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
        return result
          ? [
              { type: "Lead", id },
              { type: "Activity", id: `LEAD:${id}` },
              { type: "Attachment", id: `LEAD:${id}` },
              { type: "Lead", id: "LIST" },
              { type: "Lead", id: "DUPLICATES" },
              CONVERSIONS,
              "Account",
              "Contact",
              "Deal",
              { type: "User", id: "OWNED" },
              ...currency,
            ]
          : [{ type: "Lead", id }, ...currency];
      },
    }),
  }),
});

export const { useConvertLeadMutation, useListLeadConversionsQuery } =
  leadConversionApi;
