import { baseApi } from "@/store/api/baseApi";
import { exportCountQuery, exportFileQuery } from "@/store/api/exportEndpoints";
import type { ExportCount, ExportCountParams, ExportParams, ExportedFile } from "@/types";
import type {
  AddClientServiceRequest,
  AskForDocumentsRequest,
  AssigneeOption,
  AssignClientServiceRequest,
  ChangeServiceDueRequest,
  ClientServiceItem,
  EndClientServiceRequest,
  ListClientServicesParams,
  ListServiceCyclesParams,
  MoveServiceCycleRequest,
  Paginated,
  ResumeClientServiceRequest,
  ServiceBoard,
  ServiceBoardParams,
  ServiceWorkCard,
  ServiceWorkDetail,
  ServiceWorkFilterParams,
  ServiceWorkHistory,
  ServiceWorkSummary,
  UpdateClientServiceRequest,
  UpdateServiceCycleRequest,
} from "@/types";

const ifMatch = (updatedAt: string) => ({ "If-Match": `"${updatedAt}"` });

const SERVICE_LIST = { type: "ClientService", id: "LIST" } as const;
const WORK_LIST = { type: "ServiceCycle", id: "LIST" } as const;
const WORK_BOARD = { type: "ServiceCycle", id: "BOARD" } as const;
const WORK_SUMMARY = { type: "ServiceCycle", id: "SUMMARY" } as const;

/** What a change to a client service touches: its rows, its work and the client's setup panel. */
function afterServiceChange(id: string, accountId: string | undefined) {
  return [
    { type: "ClientService" as const, id },
    SERVICE_LIST,
    WORK_LIST,
    WORK_BOARD,
    WORK_SUMMARY,
    ...(accountId
      ? [{ type: "Engagement" as const, id: `ACCOUNT-${accountId}` }]
      : []),
  ];
}

/** What a change to one piece of work touches: itself, the lists, the board and its service. */
function afterWorkChange(id: string, clientServiceId: string | undefined) {
  return [
    { type: "ServiceCycle" as const, id },
    WORK_LIST,
    WORK_BOARD,
    WORK_SUMMARY,
    SERVICE_LIST,
    ...(clientServiceId
      ? [{ type: "ClientService" as const, id: clientServiceId }]
      : []),
  ];
}

export const clientServicesApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    exportServiceWorkCount: builder.query<ExportCount, ExportCountParams<ListServiceCyclesParams>>({
      query: exportCountQuery<ListServiceCyclesParams>("/service-cycles/export/count"),
      providesTags: [{ type: "ServiceCycle", id: "LIST" }],
      keepUnusedDataFor: 0,
    }),
    exportServiceWork: builder.mutation<ExportedFile, ExportParams<ListServiceCyclesParams>>({
      query: exportFileQuery<ListServiceCyclesParams>("/service-cycles/export"),
      invalidatesTags: ["AuditLog"],
    }),
    listClientServices: builder.query<
      Paginated<ClientServiceItem>,
      ListClientServicesParams | void
    >({
      query: (params) => ({
        url: "/client-services",
        params: params ?? undefined,
      }),
      providesTags: (result) => [
        SERVICE_LIST,
        ...(result?.items.map(({ id }) => ({
          type: "ClientService" as const,
          id,
        })) ?? []),
      ],
    }),
    getClientService: builder.query<ClientServiceItem, string>({
      query: (id) => `/client-services/${id}`,
      providesTags: (_result, _error, id) => [{ type: "ClientService", id }],
    }),
    /** People who can do client service work. No tags: a short-lived picker. */
    clientServiceAssigneeOptions: builder.query<
      Paginated<AssigneeOption>,
      { search?: string; excludeId?: string; limit?: number }
    >({
      query: (params) => ({
        url: "/client-services/assignee-options",
        params,
      }),
    }),
    addClientService: builder.mutation<
      ClientServiceItem,
      AddClientServiceRequest
    >({
      query: (body) => ({ url: "/client-services", method: "POST", body }),
      invalidatesTags: (_result, error, { accountId }) =>
        error
          ? []
          : [
              SERVICE_LIST,
              WORK_LIST,
              WORK_BOARD,
              WORK_SUMMARY,
              { type: "Engagement" as const, id: `ACCOUNT-${accountId}` },
            ],
    }),
    updateClientService: builder.mutation<
      ClientServiceItem,
      { id: string; version: string; body: UpdateClientServiceRequest }
    >({
      query: ({ id, version, body }) => ({
        url: `/client-services/${id}`,
        method: "PATCH",
        headers: ifMatch(version),
        body,
      }),
      invalidatesTags: (result, _error, { id }) =>
        afterServiceChange(id, result?.client.id),
    }),
    assignClientService: builder.mutation<
      ClientServiceItem,
      { id: string; version: string; body: AssignClientServiceRequest }
    >({
      query: ({ id, version, body }) => ({
        url: `/client-services/${id}/assign`,
        method: "POST",
        headers: ifMatch(version),
        body,
      }),
      invalidatesTags: (result, _error, { id }) =>
        afterServiceChange(id, result?.client.id),
    }),
    pauseClientService: builder.mutation<
      ClientServiceItem,
      { id: string; version: string }
    >({
      query: ({ id, version }) => ({
        url: `/client-services/${id}/pause`,
        method: "POST",
        headers: ifMatch(version),
        body: {},
      }),
      invalidatesTags: (result, _error, { id }) =>
        afterServiceChange(id, result?.client.id),
    }),
    resumeClientService: builder.mutation<
      ClientServiceItem,
      { id: string; version: string; body: ResumeClientServiceRequest }
    >({
      query: ({ id, version, body }) => ({
        url: `/client-services/${id}/resume`,
        method: "POST",
        headers: ifMatch(version),
        body,
      }),
      invalidatesTags: (result, _error, { id }) =>
        afterServiceChange(id, result?.client.id),
    }),
    endClientService: builder.mutation<
      ClientServiceItem,
      { id: string; version: string; body: EndClientServiceRequest }
    >({
      query: ({ id, version, body }) => ({
        url: `/client-services/${id}/end`,
        method: "POST",
        headers: ifMatch(version),
        body,
      }),
      invalidatesTags: (result, _error, { id }) =>
        afterServiceChange(id, result?.client.id),
    }),

    listServiceCycles: builder.query<
      Paginated<ServiceWorkCard>,
      ListServiceCyclesParams | void
    >({
      query: (params) => ({
        url: "/service-cycles",
        params: params ?? undefined,
      }),
      providesTags: (result) => [
        WORK_LIST,
        ...(result?.items.map(({ id }) => ({
          type: "ServiceCycle" as const,
          id,
        })) ?? []),
      ],
    }),
    /** Every column in one request; `limit` applies to each column. */
    getServiceBoard: builder.query<ServiceBoard, ServiceBoardParams | void>({
      query: (params) => ({
        url: "/service-cycles/board",
        params: params ?? undefined,
      }),
      providesTags: (result) => [
        WORK_BOARD,
        ...(result?.columns.flatMap((column) =>
          column.items.map(({ id }) => ({
            type: "ServiceCycle" as const,
            id,
          })),
        ) ?? []),
      ],
    }),
    getServiceWorkSummary: builder.query<
      ServiceWorkSummary,
      ServiceWorkFilterParams | void
    >({
      query: (params) => ({
        url: "/service-cycles/summary",
        params: params ?? undefined,
      }),
      providesTags: [WORK_SUMMARY],
    }),
    getServiceCycle: builder.query<ServiceWorkDetail, string>({
      query: (id) => `/service-cycles/${id}`,
      providesTags: (_result, _error, id) => [{ type: "ServiceCycle", id }],
    }),
    getServiceCycleHistory: builder.query<
      ServiceWorkHistory,
      { id: string; cursor?: string; limit?: number }
    >({
      query: ({ id, ...params }) => ({
        url: `/service-cycles/${id}/history`,
        params,
      }),
      providesTags: (_result, _error, { id }) => [
        { type: "ServiceCycle", id },
      ],
    }),
    moveServiceCycle: builder.mutation<
      ServiceWorkDetail,
      {
        id: string;
        version: string;
        body: MoveServiceCycleRequest;
        clientServiceId?: string;
      }
    >({
      query: ({ id, version, body }) => ({
        url: `/service-cycles/${id}/status`,
        method: "PATCH",
        headers: ifMatch(version),
        body,
      }),
      // A failed move may mean the work changed under the board, so it is read again.
      invalidatesTags: (result, _error, { id, clientServiceId }) =>
        afterWorkChange(id, result?.clientServiceId ?? clientServiceId),
    }),
    updateServiceCycle: builder.mutation<
      ServiceWorkDetail,
      { id: string; version: string; body: UpdateServiceCycleRequest }
    >({
      query: ({ id, version, body }) => ({
        url: `/service-cycles/${id}`,
        method: "PATCH",
        headers: ifMatch(version),
        body,
      }),
      invalidatesTags: (result, _error, { id }) =>
        afterWorkChange(id, result?.clientServiceId),
    }),
    assignServiceCycle: builder.mutation<
      ServiceWorkDetail,
      { id: string; version: string; assigneeId: string }
    >({
      query: ({ id, version, assigneeId }) => ({
        url: `/service-cycles/${id}/assign`,
        method: "POST",
        headers: ifMatch(version),
        body: { assigneeId },
      }),
      invalidatesTags: (result, _error, { id }) =>
        afterWorkChange(id, result?.clientServiceId),
    }),
    changeServiceCycleDue: builder.mutation<
      ServiceWorkDetail,
      { id: string; version: string; body: ChangeServiceDueRequest }
    >({
      query: ({ id, version, body }) => ({
        url: `/service-cycles/${id}/due-date`,
        method: "PATCH",
        headers: ifMatch(version),
        body,
      }),
      invalidatesTags: (result, _error, { id }) =>
        afterWorkChange(id, result?.clientServiceId),
    }),
    /** Asks the client for documents: moves the work to Waiting for documents and emails the client. */
    askForDocuments: builder.mutation<
      ServiceWorkDetail,
      { id: string; version: string; body: AskForDocumentsRequest }
    >({
      query: ({ id, version, body }) => ({
        url: `/service-cycles/${id}/document-requests`,
        method: "POST",
        headers: ifMatch(version),
        body,
      }),
      invalidatesTags: (result, _error, { id }) =>
        afterWorkChange(id, result?.clientServiceId),
    }),
    sendDocumentRequestAgain: builder.mutation<
      ServiceWorkDetail,
      { id: string; version: string }
    >({
      query: ({ id, version }) => ({
        url: `/service-cycles/${id}/document-request/send`,
        method: "POST",
        headers: ifMatch(version),
        body: {},
      }),
      invalidatesTags: (result, _error, { id }) =>
        afterWorkChange(id, result?.clientServiceId),
    }),
    stopDocumentRequest: builder.mutation<
      ServiceWorkDetail,
      { id: string; version: string }
    >({
      query: ({ id, version }) => ({
        url: `/service-cycles/${id}/document-request/stop`,
        method: "POST",
        headers: ifMatch(version),
        body: {},
      }),
      invalidatesTags: (result, _error, { id }) =>
        afterWorkChange(id, result?.clientServiceId),
    }),
  }),
});

export const {
  useListClientServicesQuery,
  useGetClientServiceQuery,
  useClientServiceAssigneeOptionsQuery,
  useAddClientServiceMutation,
  useUpdateClientServiceMutation,
  useAssignClientServiceMutation,
  usePauseClientServiceMutation,
  useResumeClientServiceMutation,
  useEndClientServiceMutation,
  useListServiceCyclesQuery,
  useGetServiceBoardQuery,
  useGetServiceWorkSummaryQuery,
  useGetServiceCycleQuery,
  useGetServiceCycleHistoryQuery,
  useMoveServiceCycleMutation,
  useUpdateServiceCycleMutation,
  useAssignServiceCycleMutation,
  useChangeServiceCycleDueMutation,
  useAskForDocumentsMutation,
  useSendDocumentRequestAgainMutation,
  useStopDocumentRequestMutation,
} = clientServicesApi;
