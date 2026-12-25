import { baseApi } from "@/store/api/baseApi";
import type {
  ListNotificationsParams,
  NotificationItem,
  NotificationPreferences,
  Paginated,
  PushConfig,
  PushDevice,
  PushTestResult,
  SavePushDeviceRequest,
  UnreadNotifications,
  UpdateNotificationPreferencesRequest,
} from "@/types";

const COUNT = { type: "Notification", id: "COUNT" } as const;
const LIST = { type: "Notification", id: "LIST" } as const;
const PUSH_CONFIG = { type: "Notification", id: "PUSH_CONFIG" } as const;
const PUSH_DEVICES = { type: "Notification", id: "PUSH_DEVICES" } as const;
const PREFERENCES = { type: "Notification", id: "PREFERENCES" } as const;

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
    /** Whether this server has push on, and the public key to subscribe with. */
    getPushConfig: builder.query<PushConfig, void>({
      query: () => "/notifications/push/config",
      providesTags: [PUSH_CONFIG],
    }),
    /** The signed-in person's devices (at most 10, one page). */
    listPushDevices: builder.query<Paginated<PushDevice>, void>({
      query: () => "/notifications/push/devices",
      providesTags: [PUSH_DEVICES],
    }),
    /** An upsert by endpoint: it also moves a shared browser to the person now signed in. */
    savePushDevice: builder.mutation<PushDevice, SavePushDeviceRequest>({
      query: (body) => ({
        url: "/notifications/push/devices",
        method: "POST",
        body,
      }),
      invalidatesTags: [PUSH_DEVICES],
    }),
    removePushDevice: builder.mutation<{ id: string }, string>({
      query: (id) => ({
        url: `/notifications/push/devices/${id}`,
        method: "DELETE",
        body: {},
      }),
      invalidatesTags: [PUSH_DEVICES],
    }),
    sendTestPush: builder.mutation<PushTestResult, void>({
      query: () => ({ url: "/notifications/push/test", method: "POST", body: {} }),
      invalidatesTags: [PUSH_DEVICES],
    }),
    getNotificationPreferences: builder.query<NotificationPreferences, void>({
      query: () => "/notifications/preferences",
      providesTags: [PREFERENCES],
    }),
    updateNotificationPreferences: builder.mutation<
      NotificationPreferences,
      UpdateNotificationPreferencesRequest
    >({
      query: (body) => ({
        url: "/notifications/preferences",
        method: "PUT",
        body,
      }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          // The answer is the whole list: show it now so a switch does not flicker back.
          dispatch(
            notificationsApi.util.updateQueryData(
              "getNotificationPreferences",
              undefined,
              () => data,
            ),
          );
        } catch {
          // The caller shows the error and undoes its switch.
        }
      },
      invalidatesTags: [PREFERENCES],
    }),
  }),
});

export const {
  useGetUnreadNotificationsQuery,
  useListNotificationsQuery,
  useMarkNotificationReadMutation,
  useMarkAllNotificationsReadMutation,
  useGetPushConfigQuery,
  useListPushDevicesQuery,
  useSavePushDeviceMutation,
  useRemovePushDeviceMutation,
  useSendTestPushMutation,
  useGetNotificationPreferencesQuery,
  useUpdateNotificationPreferencesMutation,
} = notificationsApi;
