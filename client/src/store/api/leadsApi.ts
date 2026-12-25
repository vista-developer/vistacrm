import { baseApi } from "@/store/api/baseApi";
import { exportCountQuery, exportFileQuery } from "@/store/api/exportEndpoints";
import type { ExportCount, ExportCountParams, ExportParams, ExportedFile } from "@/types";
import type {
  CheckLeadDuplicatesParams,
  CreateLeadRequest,
  LeadDetail,
  LeadDuplicates,
  LeadListItem,
  ListLeadsParams,
  Paginated,
  UpdateLeadRequest,
} from "@/types";

const LEAD_LIST = { type: "Lead", id: "LIST" } as const;
const LEAD_DUPLICATES = { type: "Lead", id: "DUPLICATES" } as const;
const TAG_OPTIONS = { type: "Tag", id: "OPTIONS" } as const;
/** What a user owns changes when a lead is added, archived or moved. */
const OWNED = { type: "User", id: "OWNED" } as const;

export const leadsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    exportLeadsCount: builder.query<ExportCount, ExportCountParams<ListLeadsParams>>({
      query: exportCountQuery<ListLeadsParams>("/leads/export/count"),
      providesTags: [{ type: "Lead", id: "LIST" }],
      keepUnusedDataFor: 0,
    }),
    exportLeads: builder.mutation<ExportedFile, ExportParams<ListLeadsParams>>({
      query: exportFileQuery<ListLeadsParams>("/leads/export"),
      invalidatesTags: ["AuditLog"],
    }),
    listLeads: builder.query<Paginated<LeadListItem>, ListLeadsParams | void>({
      query: (params) => ({ url: "/leads", params: params ?? undefined }),
      providesTags: (result) => [
        LEAD_LIST,
        ...(result?.items.map(({ id }) => ({ type: "Lead" as const, id })) ??
          []),
      ],
    }),
    getLead: builder.query<LeadDetail, string>({
      query: (id) => `/leads/${id}`,
      providesTags: (_result, _error, id) => [{ type: "Lead", id }],
    }),
    checkLeadDuplicates: builder.query<
      LeadDuplicates,
      CheckLeadDuplicatesParams
    >({
      query: (params) => ({ url: "/leads/duplicates", params }),
      providesTags: [LEAD_DUPLICATES],
    }),
    createLead: builder.mutation<LeadDetail, CreateLeadRequest>({
      query: (body) => ({ url: "/leads", method: "POST", body }),
      invalidatesTags: [LEAD_LIST, LEAD_DUPLICATES, OWNED, TAG_OPTIONS],
    }),
    updateLead: builder.mutation<
      LeadDetail,
      { id: string; body: UpdateLeadRequest; expectedUpdatedAt?: string }
    >({
      query: ({ id, expectedUpdatedAt, body }) => ({
        url: `/leads/${id}`,
        method: "PATCH",
        headers: expectedUpdatedAt
          ? { "If-Match": `"${expectedUpdatedAt}"` }
          : undefined,
        body,
      }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "Lead", id },
        { type: "Lead", id: `HISTORY:${id}` },
        LEAD_LIST,
        LEAD_DUPLICATES,
        TAG_OPTIONS,
        // A status change starts or stops the follow-up plan.
        "FollowUp",
      ],
    }),
    archiveLead: builder.mutation<LeadDetail, string>({
      query: (id) => ({
        url: `/leads/${id}/archive`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Lead", id },
        { type: "Lead", id: `HISTORY:${id}` },
        "Activity",
        "Attachment",
        LEAD_LIST,
        LEAD_DUPLICATES,
        OWNED,
        "FollowUp",
      ],
    }),
    /** "Keep with <owner>": the holding person keeps an automatic lead; clears Needs assigning. */
    keepLeadOwner: builder.mutation<LeadDetail, string>({
      query: (id) => ({
        url: `/leads/${id}/keep-owner`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Lead", id },
        { type: "Lead", id: `HISTORY:${id}` },
        LEAD_LIST,
        "Dashboard",
      ],
    }),
    unarchiveLead: builder.mutation<LeadDetail, string>({
      query: (id) => ({
        url: `/leads/${id}/unarchive`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Lead", id },
        { type: "Lead", id: `HISTORY:${id}` },
        "Activity",
        "Attachment",
        LEAD_LIST,
        LEAD_DUPLICATES,
        OWNED,
        "FollowUp",
      ],
    }),
  }),
});

export const {
  useListLeadsQuery,
  useGetLeadQuery,
  useCheckLeadDuplicatesQuery,
  useCreateLeadMutation,
  useUpdateLeadMutation,
  useArchiveLeadMutation,
  useUnarchiveLeadMutation,
  useKeepLeadOwnerMutation,
} = leadsApi;
