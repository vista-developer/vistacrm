import { baseApi } from "@/store/api/baseApi";
import type {
  ListNotificationsParams,
  NotificationItem,
  Paginated,
  UnreadNotifications,
} from "@/types";

const COUNT = { type: "Notification", id: "COUNT" } as const;
const LIST = { type: "Notification", id: "LIST" } as const;

export const notificationsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    /** The bell's number and newest unread message. Polled by the bell. */
    getUnreadNotifications: builder.query<UnreadNotifications, void>({
      query: () => "/notifications/unread-count",
      providesTags: [COUNT],
    }),
    /** Use `refetchOnMountOrArgChange`: new ones arrive while the list is closed. */
    listNotifications: builder.query<
      Paginated<NotificationItem>,
      ListNotificationsParams | void
    >({
      query: (params) => ({
        url: "/notifications",
        params: params ?? undefined,
      }),
      providesTags: [LIST],
    }),
    markNotificationRead: builder.mutation<NotificationItem, string>({
      query: (id) => ({
        url: `/notifications/${id}/read`,
        method: "POST",
        body: {},
      }),
      async onQueryStarted(id, { dispatch, getState, queryFulfilled }) {
        const readAt = new Date().toISOString();
        const patches = notificationsApi.util
          .selectInvalidatedBy(getState(), [LIST])
          .filter((entry) => entry.endpointName === "listNotifications")
          .map((entry) =>
            dispatch(
              notificationsApi.util.updateQueryData(
                "listNotifications",
                entry.originalArgs as ListNotificationsParams | void,
                (draft) => {
                  const item = draft.items.find((n) => n.id === id);
                  if (item && !item.readAt) item.readAt = readAt;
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
      invalidatesTags: [COUNT, LIST],
    }),
    markAllNotificationsRead: builder.mutation<{ count: number }, void>({
      query: () => ({ url: "/notifications/read-all", method: "POST", body: {} }),
      invalidatesTags: [COUNT, LIST],
    }),
  }),
});

export const {
  useGetUnreadNotificationsQuery,
  useListNotificationsQuery,
  useMarkNotificationReadMutation,
  useMarkAllNotificationsReadMutation,
} = notificationsApi;
