import { baseApi } from "@/store/api/baseApi";
import { exportCountQuery, exportFileQuery } from "@/store/api/exportEndpoints";
import type { ExportCount, ExportCountParams, ExportParams, ExportedFile } from "@/types";
import type {
  AssigneeOption,
  CompleteFollowUpRequest,
  CompleteResult,
  CreateFollowUpRequest,
  FollowUpItem,
  ListFollowUpAssigneesParams,
  ListFollowUpsParams,
  ListRecordFollowUpsParams,
  Paginated,
  ReassignEntity,
  RecordFollowUps,
  UpdateFollowUpRequest,
} from "@/types";

const LEAD_LIST = { type: "Lead", id: "LIST" } as const;
/** What a user owns includes their open follow-ups, so every write refreshes it. */
const OWNED = { type: "User", id: "OWNED" } as const;
/** The `User` tag of `listAssigneeOptions`: who can be chosen changes with people and roles. */
const OWNER_OPTIONS = { type: "User", id: "OWNER_OPTIONS" } as const;

/**
 * A lead shows its next follow-up in its header, the list and the board, so a write on a lead's
 * follow-up refreshes that lead and the lead lists. Without a record, every lead is refreshed.
 */
type Target = { entity: ReassignEntity; id: string };

function afterWrite(target: Target | null | undefined) {
  const lead =
    !target
      ? ["Lead" as const]
      : target.entity === "LEADS"
        ? [{ type: "Lead" as const, id: target.id }, LEAD_LIST]
        : [];
  return ["FollowUp" as const, OWNED, ...lead];
}

export const followUpsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    exportFollowUpsCount: builder.query<ExportCount, ExportCountParams<ListFollowUpsParams>>({
      query: exportCountQuery<ListFollowUpsParams>("/follow-ups/export/count"),
      providesTags: [{ type: "FollowUp", id: "LIST" }],
      keepUnusedDataFor: 0,
    }),
    exportFollowUps: builder.mutation<ExportedFile, ExportParams<ListFollowUpsParams>>({
      query: exportFileQuery<ListFollowUpsParams>("/follow-ups/export"),
      invalidatesTags: ["AuditLog"],
    }),
    listFollowUps: builder.query<
      Paginated<FollowUpItem>,
      ListFollowUpsParams | void
    >({
      query: (params) => ({
        url: "/follow-ups",
        params: params ?? undefined,
      }),
      providesTags: (result) => [
        { type: "FollowUp", id: "LIST" },
        ...(result?.items.map(({ id }) => ({ type: "FollowUp" as const, id })) ??
          []),
      ],
    }),
    listRecordFollowUps: builder.query<
      RecordFollowUps,
      ListRecordFollowUpsParams
    >({
      query: (params) => ({ url: "/follow-ups/for-record", params }),
      providesTags: (result, _error, { entity, recordId }) => [
        { type: "FollowUp", id: `RECORD:${entity}:${recordId}` },
        ...(result?.items.map(({ id }) => ({ type: "FollowUp" as const, id })) ??
          []),
      ],
    }),
    listFollowUpAssignees: builder.query<
      Paginated<AssigneeOption>,
      ListFollowUpAssigneesParams
    >({
      query: (params) => ({ url: "/follow-ups/assignee-options", params }),
      providesTags: [OWNER_OPTIONS],
    }),
    createFollowUp: builder.mutation<FollowUpItem, CreateFollowUpRequest>({
      query: (body) => ({ url: "/follow-ups", method: "POST", body }),
      invalidatesTags: (_result, _error, { entity, recordId }) =>
        afterWrite({ entity, id: recordId }),
    }),
    updateFollowUp: builder.mutation<FollowUpItem, UpdateFollowUpRequest>({
      query: ({ id, ...body }) => ({
        url: `/follow-ups/${id}`,
        method: "PATCH",
        body,
      }),
      // Also on an error: a 409 means someone else changed it, so what is shown is stale.
      invalidatesTags: (result) => afterWrite(result?.record),
    }),
    completeFollowUp: builder.mutation<CompleteResult, CompleteFollowUpRequest>(
      {
        query: ({ id, ...body }) => ({
          url: `/follow-ups/${id}/complete`,
          method: "POST",
          body,
        }),
        // The outcome can change the lead's status, and finishing is logged in Activity.
        invalidatesTags: (result) => [
          ...afterWrite(result?.followUp.record),
          "Activity",
          ...(result?.followUp.record?.entity === "LEADS"
            ? [
                {
                  type: "Lead" as const,
                  id: `HISTORY:${result.followUp.record.id}`,
                },
              ]
            : []),
        ],
      },
    ),
    setFollowUpStatus: builder.mutation<
      FollowUpItem,
      { id: string; status: "OPEN" | "CANCELLED" }
    >({
      query: ({ id, status }) => ({
        url: `/follow-ups/${id}/status`,
        method: "PATCH",
        body: { status },
      }),
      invalidatesTags: (result) => afterWrite(result?.record),
    }),
    deleteFollowUp: builder.mutation<
      { id: string },
      { id: string; record: FollowUpItem["record"] }
    >({
      query: ({ id }) => ({
        url: `/follow-ups/${id}`,
        method: "DELETE",
        body: {},
      }),
      invalidatesTags: (_result, _error, { record }) => afterWrite(record),
    }),
    startFollowUpPlan: builder.mutation<{ started: true }, string>({
      query: (leadId) => ({
        url: `/leads/${leadId}/follow-up-plan`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (_result, _error, leadId) =>
        afterWrite({ entity: "LEADS", id: leadId }),
    }),
    stopFollowUpPlan: builder.mutation<{ stopped: true }, string>({
      query: (leadId) => ({
        url: `/leads/${leadId}/follow-up-plan/stop`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (_result, _error, leadId) =>
        afterWrite({ entity: "LEADS", id: leadId }),
    }),
  }),
});

export const {
  useListFollowUpsQuery,
  useListRecordFollowUpsQuery,
  useListFollowUpAssigneesQuery,
  useCreateFollowUpMutation,
  useUpdateFollowUpMutation,
  useCompleteFollowUpMutation,
  useSetFollowUpStatusMutation,
  useDeleteFollowUpMutation,
  useStartFollowUpPlanMutation,
  useStopFollowUpPlanMutation,
} = followUpsApi;
