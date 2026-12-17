import { baseApi } from "@/store/api/baseApi";
import type {
  HandOverRequest,
  HandOverResult,
  OwnedSummary,
  OwnedSummaryParams,
  ReassignRecordsRequest,
  ReassignResult,
} from "@/types";

/** What a user owns changes with every move, so moves refresh it. */
const OWNED = { type: "User", id: "OWNED" } as const;

/**
 * Whole `Account` and `Contact` types are invalidated, not only the lists: owner pickers,
 * duplicate matches, relations and History all depend on who owns a record.
 */
const AFTER_MOVE = [
  "Account",
  "Contact",
  "Lead",
  "Deal",
  "FollowUp",
  "Attachment",
  OWNED,
] as const;

export const ownershipApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    reassignRecords: builder.mutation<ReassignResult, ReassignRecordsRequest>({
      query: (body) => ({ url: "/records/reassign", method: "POST", body }),
      invalidatesTags: [...AFTER_MOVE],
    }),
    handOverRecords: builder.mutation<HandOverResult, HandOverRequest>({
      query: (body) => ({ url: "/records/hand-over", method: "POST", body }),
      invalidatesTags: [...AFTER_MOVE],
    }),
    getOwnedSummary: builder.query<OwnedSummary, OwnedSummaryParams>({
      query: (params) => ({ url: "/records/owned-summary", params }),
      providesTags: [OWNED],
    }),
  }),
});

export const {
  useReassignRecordsMutation,
  useHandOverRecordsMutation,
  useGetOwnedSummaryQuery,
} = ownershipApi;
