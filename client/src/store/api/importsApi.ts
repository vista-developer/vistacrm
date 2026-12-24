import { baseApi } from "@/store/api/baseApi";
import { exportFileResponseHandler } from "@/lib/file-response";
import { UPLOAD_PROGRESS_HEADER } from "@/lib/upload-fetch";
import type {
  CheckImportRequest,
  ExportedFile,
  ImportEntity,
  ImportJobListItem,
  ImportJobView,
  ImportTemplateRequest,
  ListImportsParams,
  Paginated,
} from "@/types";

const LIST = { type: "ImportJob", id: "LIST" } as const;

const ENTITY_TAG = {
  LEADS: "Lead",
  ACCOUNTS: "Account",
  CONTACTS: "Contact",
} as const satisfies Record<ImportEntity, "Lead" | "Account" | "Contact">;

/**
 * Imports (feature 27, part C). A file is checked first (nothing is added), then started, and the
 * job is followed until it ends. Rows added change the list they went to, so cancelling, and
 * the page that sees a job end, refresh that list.
 */
export const importsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    /**
     * `FormData`, no Content-Type, so the browser adds the boundary. Start it with
     * `initiate(arg, { track: false })`: a `File` is not serializable and must not sit in the store.
     */
    checkImport: builder.mutation<ImportJobView, CheckImportRequest>({
      query: ({ entity, file, defaultSourceId, ownerId, duplicates, progressKey }) => {
        const body = new FormData();
        if (defaultSourceId) body.append("defaultSourceId", defaultSourceId);
        if (ownerId) body.append("ownerId", ownerId);
        if (duplicates) body.append("duplicates", duplicates);
        body.append("file", file);
        return {
          url: `/imports/${entity}`,
          method: "POST",
          body,
          headers: progressKey
            ? { [UPLOAD_PROGRESS_HEADER]: progressKey }
            : undefined,
        };
      },
      invalidatesTags: [LIST],
    }),
    startImport: builder.mutation<ImportJobView, string>({
      query: (id) => ({ url: `/imports/${id}/start`, method: "POST", body: {} }),
      invalidatesTags: (_result, _error, id) => [
        { type: "ImportJob", id },
        LIST,
        "AuditLog",
      ],
    }),
    cancelImport: builder.mutation<
      ImportJobView,
      { id: string; entity: ImportEntity }
    >({
      query: ({ id }) => ({
        url: `/imports/${id}/cancel`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (_result, _error, { id, entity }) => [
        { type: "ImportJob", id },
        LIST,
        "AuditLog",
        ENTITY_TAG[entity],
      ],
    }),
    getImport: builder.query<ImportJobView, string>({
      query: (id) => `/imports/${id}`,
      providesTags: (_result, _error, id) => [{ type: "ImportJob", id }],
    }),
    listImports: builder.query<Paginated<ImportJobListItem>, ListImportsParams>({
      query: (params) => ({ url: "/imports", params }),
      providesTags: [LIST],
    }),
    /** A mutation so nothing is cached; the file is an object URL the caller revokes. */
    downloadImportTemplate: builder.mutation<ExportedFile, ImportTemplateRequest>({
      query: ({ entity, format }) => ({
        url: `/imports/${entity}/template`,
        method: "GET",
        params: { format },
        responseHandler: exportFileResponseHandler,
        cache: "no-store",
      }),
    }),
  }),
});

export const {
  useCheckImportMutation,
  useStartImportMutation,
  useCancelImportMutation,
  useGetImportQuery,
  useListImportsQuery,
} = importsApi;
