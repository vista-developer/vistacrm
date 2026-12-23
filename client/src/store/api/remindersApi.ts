import { baseApi } from "@/store/api/baseApi";
import type {
  CreateReminderRuleRequest,
  DeleteReminderRuleRequest,
  ListReminderRulesParams,
  Paginated,
  ReminderRuleItem,
  ReminderSubjectFacts,
  UpdateReminderRuleRequest,
} from "@/types";

const LIST = { type: "ReminderRule", id: "LIST" } as const;
const SUBJECTS = { type: "ReminderRule", id: "SUBJECTS" } as const;

export const remindersApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listReminderRules: builder.query<
      Paginated<ReminderRuleItem>,
      ListReminderRulesParams | void
    >({
      query: (params) => ({
        url: "/reminder-rules",
        params: params ?? undefined,
      }),
      providesTags: (result) => [
        LIST,
        ...(result?.items.map(({ id }) => ({
          type: "ReminderRule" as const,
          id,
        })) ?? []),
      ],
    }),
    /** What each kind of reminder accepts. Needs REMINDERS view. */
    listReminderRuleSubjects: builder.query<ReminderSubjectFacts[], void>({
      query: () => "/reminder-rules/subjects",
      providesTags: [SUBJECTS],
    }),
    createReminderRule: builder.mutation<
      ReminderRuleItem,
      CreateReminderRuleRequest
    >({
      query: (body) => ({ url: "/reminder-rules", method: "POST", body }),
      invalidatesTags: [LIST],
    }),
    updateReminderRule: builder.mutation<
      ReminderRuleItem,
      UpdateReminderRuleRequest
    >({
      query: ({ id, ...body }) => ({
        url: `/reminder-rules/${id}`,
        method: "PATCH",
        body,
      }),
      // A switch flips at once and flips back if the save fails.
      async onQueryStarted(arg, { dispatch, getState, queryFulfilled }) {
        const { id, isActive } = arg;
        // Only a switch is optimistic: it is the one change with nothing to type.
        const onlySwitch =
          Object.keys(arg)
            .filter((k) => k !== "id" && k !== "version")
            .join() === "isActive";
        if (!onlySwitch || isActive === undefined) return;
        const patches = remindersApi.util
          .selectInvalidatedBy(getState(), [{ type: "ReminderRule", id }])
          .filter((entry) => entry.endpointName === "listReminderRules")
          .map((entry) =>
            dispatch(
              remindersApi.util.updateQueryData(
                "listReminderRules",
                entry.originalArgs as ListReminderRulesParams | void,
                (draft) => {
                  const rule = draft.items.find((item) => item.id === id);
                  if (rule) rule.isActive = isActive;
                },
              ),
            ),
          );
        try {
          await queryFulfilled;
        } catch {
          for (const patch of patches) patch.undo();
        }
      },
      // Also on an error: a 409 means someone else changed it, so what is shown is stale.
      invalidatesTags: (_result, _error, { id }) => [
        LIST,
        { type: "ReminderRule", id },
      ],
    }),
    deleteReminderRule: builder.mutation<
      { id: string },
      DeleteReminderRuleRequest
    >({
      query: ({ id, version }) => ({
        url: `/reminder-rules/${id}`,
        method: "DELETE",
        body: { version },
      }),
      invalidatesTags: (_result, _error, { id }) => [
        LIST,
        { type: "ReminderRule", id },
      ],
    }),
  }),
});

export const {
  useListReminderRulesQuery,
  useListReminderRuleSubjectsQuery,
  useCreateReminderRuleMutation,
  useUpdateReminderRuleMutation,
  useDeleteReminderRuleMutation,
} = remindersApi;
