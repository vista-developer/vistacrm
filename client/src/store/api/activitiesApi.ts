import { baseApi } from "@/store/api/baseApi";
import type {
  CreateActivityRequest,
  ReassignEntity,
  Timeline,
  TimelineArg,
  UpdateActivityRequest,
} from "@/types";

const TIMELINE_PAGE_SIZE = 20;

const ENTITY_PATH: Record<ReassignEntity, string> = {
  LEADS: "leads",
  ACCOUNTS: "accounts",
  CONTACTS: "contacts",
  DEALS: "deals",
};

const RECORD_TYPE = {
  LEADS: "Lead",
  ACCOUNTS: "Account",
  CONTACTS: "Contact",
  DEALS: "Deal",
} as const satisfies Record<ReassignEntity, string>;

/**
 * One entry shows on several records (a deal's call is also on its company and contact), so every
 * write invalidates the whole `Activity` type.
 */
export const activitiesApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getTimeline: builder.infiniteQuery<
      Timeline,
      TimelineArg,
      string | null
    >({
      infiniteQueryOptions: {
        initialPageParam: null,
        getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
      },
      query: ({ queryArg: { entity, id, show }, pageParam }) => ({
        url: `/${ENTITY_PATH[entity]}/${id}/timeline`,
        params: {
          show,
          limit: TIMELINE_PAGE_SIZE,
          ...(pageParam ? { cursor: pageParam } : {}),
        },
      }),
      providesTags: (_result, _error, { entity, id }) => [
        { type: "Activity", id: `${entity}:${id}` },
        { type: RECORD_TYPE[entity], id },
        ...(entity === "LEADS"
          ? [{ type: "Lead" as const, id: `HISTORY:${id}` }]
          : []),
        // A company gathers its contacts' entries and a contact its company's changes, so a
        // contact that moves or is reassigned changes what these show (as History did).
        ...(entity === "ACCOUNTS" || entity === "CONTACTS"
          ? [{ type: "Contact" as const, id: "RELATIONS" }]
          : []),
      ],
    }),
    addActivity: builder.mutation<{ id: string }, CreateActivityRequest>({
      query: (body) => ({ url: "/activities", method: "POST", body }),
      invalidatesTags: ["Activity"],
    }),
    updateActivity: builder.mutation<{ id: string }, UpdateActivityRequest>({
      query: ({ id, ...body }) => ({
        url: `/activities/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["Activity"],
    }),
    deleteActivity: builder.mutation<{ id: string }, string>({
      query: (id) => ({
        url: `/activities/${id}`,
        method: "DELETE",
        body: {},
      }),
      invalidatesTags: ["Activity"],
    }),
  }),
});

export const {
  useGetTimelineInfiniteQuery,
  useAddActivityMutation,
  useUpdateActivityMutation,
  useDeleteActivityMutation,
} = activitiesApi;
