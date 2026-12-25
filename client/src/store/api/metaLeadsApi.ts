import { baseApi } from "@/store/api/baseApi";
import type {
  FinishMetaConnectRequest,
  ListMetaEventsParams,
  MetaDeletionStatus,
  MetaEventItem,
  MetaFormItem,
  MetaIntegrationState,
  MetaPageItem,
  Paginated,
  UpdateMetaFormRequest,
} from "@/types";

const STATE = { type: "MetaIntegration", id: "STATE" } as const;
const EVENTS = { type: "MetaIntegration", id: "EVENTS" } as const;
const LEAD_LIST = { type: "Lead", id: "LIST" } as const;

/**
 * Meta lead ads (feature 28, part A): the connection, its Pages and forms, and the list of
 * leads received. Facebook's own sign-in is a plain browser navigation (`dialogUrl`), not a request.
 */
export const metaLeadsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getMetaIntegration: builder.query<MetaIntegrationState, void>({
      query: () => "/integrations/meta",
      providesTags: [STATE],
    }),
    /** Nothing changes yet, so no tags. The caller sends the browser to `dialogUrl`. */
    startMetaConnect: builder.mutation<{ dialogUrl: string }, void>({
      query: () => ({
        url: "/integrations/meta/connect/start",
        method: "POST",
        body: {},
      }),
    }),
    finishMetaConnect: builder.mutation<
      MetaIntegrationState,
      FinishMetaConnectRequest
    >({
      query: (body) => ({
        url: "/integrations/meta/connect/finish",
        method: "POST",
        body,
      }),
      invalidatesTags: [STATE, EVENTS, "AuditLog"],
    }),
    disconnectMeta: builder.mutation<MetaIntegrationState, void>({
      query: () => ({
        url: "/integrations/meta/disconnect",
        method: "POST",
        body: {},
      }),
      invalidatesTags: [STATE, EVENTS, "AuditLog"],
    }),
    setMetaFallbackOwner: builder.mutation<MetaIntegrationState, string>({
      query: (ownerId) => ({
        url: "/integrations/meta/fallback-owner",
        method: "PATCH",
        body: { ownerId },
      }),
      invalidatesTags: [STATE, "AuditLog"],
    }),
    updateMetaPage: builder.mutation<
      MetaPageItem,
      { id: string; selected: boolean }
    >({
      query: ({ id, selected }) => ({
        url: `/integrations/meta/pages/${id}`,
        method: "PATCH",
        body: { selected },
      }),
      invalidatesTags: [STATE, "AuditLog"],
    }),
    refreshMetaForms: builder.mutation<MetaPageItem, string>({
      query: (pageId) => ({
        url: `/integrations/meta/pages/${pageId}/forms/refresh`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: [STATE],
    }),
    updateMetaForm: builder.mutation<
      MetaFormItem,
      { id: string; body: UpdateMetaFormRequest }
    >({
      query: ({ id, body }) => ({
        url: `/integrations/meta/forms/${id}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: [STATE, "AuditLog"],
    }),
    listMetaEvents: builder.query<
      Paginated<MetaEventItem>,
      ListMetaEventsParams
    >({
      query: (params) => ({ url: "/integrations/meta/events", params }),
      providesTags: [EVENTS],
    }),
    retryMetaEvent: builder.mutation<MetaEventItem, string>({
      query: (id) => ({
        url: `/integrations/meta/events/${id}/retry`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: [EVENTS, STATE, LEAD_LIST, "Dashboard", "AuditLog"],
    }),
    /** Public: the status page that Meta's data deletion link opens. */
    getMetaDeletionStatus: builder.query<MetaDeletionStatus, string>({
      query: (code) => `/public/meta/data-deletion/${code}`,
    }),
  }),
});

export const {
  useGetMetaIntegrationQuery,
  useStartMetaConnectMutation,
  useFinishMetaConnectMutation,
  useDisconnectMetaMutation,
  useSetMetaFallbackOwnerMutation,
  useUpdateMetaPageMutation,
  useRefreshMetaFormsMutation,
  useUpdateMetaFormMutation,
  useListMetaEventsQuery,
  useRetryMetaEventMutation,
  useGetMetaDeletionStatusQuery,
} = metaLeadsApi;
