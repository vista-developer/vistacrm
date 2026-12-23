import { fileResponseHandler } from "@/lib/file-response";
import { UPLOAD_PROGRESS_HEADER } from "@/lib/upload-fetch";
import { baseApi } from "@/store/api/baseApi";
import type { FileEntity, Paginated, RecordFile } from "@/types";

const ENTITY_PATH: Record<FileEntity, string> = {
  LEADS: "leads",
  ACCOUNTS: "accounts",
  CONTACTS: "contacts",
  DEALS: "deals",
  SERVICE_CYCLES: "service-cycles",
};

export type FileTarget = { entity: FileEntity; id: string };
export type ListFilesArg = FileTarget & { page: number; limit: number };

const base = ({ entity, id }: FileTarget) =>
  `/${ENTITY_PATH[entity]}/${id}/attachments`;

/**
 * One file shows on several records (a deal's file is also on its company), so every write
 * invalidates the whole `Attachment` type, and `Activity` for the "file added" lines. `id` and
 * `entity` of every endpoint but the list are the file's home (`file.home`).
 */
function afterWrite({ entity, id }: FileTarget) {
  return [
    "Attachment" as const,
    "Activity" as const,
    ...(entity === "LEADS"
      ? [{ type: "Lead" as const, id: `HISTORY:${id}` }]
      : []),
    // A file makes work "touched": the work, the board, the lists and the client services change.
    ...(entity === "SERVICE_CYCLES"
      ? [
          { type: "ServiceCycle" as const, id },
          { type: "ServiceCycle" as const, id: "LIST" },
          { type: "ServiceCycle" as const, id: "BOARD" },
          { type: "ClientService" as const, id: "LIST" },
        ]
      : []),
  ];
}

export const attachmentsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listFiles: builder.query<Paginated<RecordFile>, ListFilesArg>({
      query: ({ page, limit, ...target }) => ({
        url: base(target),
        params: { page, limit },
      }),
      providesTags: (_result, _error, { entity, id }) => [
        { type: "Attachment", id: `${entity}:${id}` },
        { type: "Attachment", id: "LIST" },
      ],
    }),
    /**
     * The body is a `FormData` and no Content-Type is set, so the browser adds the boundary.
     * Start it with `initiate(arg, { track: false })`: a `File` is not serializable, so it must
     * not sit in the mutation state. `progressKey` comes from `registerUploadProgress`.
     */
    uploadFile: builder.mutation<
      RecordFile,
      FileTarget & { file: File; progressKey?: string }
    >({
      query: ({ file, progressKey, ...target }) => {
        const body = new FormData();
        body.append("file", file);
        return {
          url: base(target),
          method: "POST",
          body,
          headers: progressKey
            ? { [UPLOAD_PROGRESS_HEADER]: progressKey }
            : undefined,
        };
      },
      invalidatesTags: (_result, _error, target) => afterWrite(target),
    }),
    renameFile: builder.mutation<
      RecordFile,
      FileTarget & { fileId: string; fileName: string }
    >({
      query: ({ fileId, fileName, ...target }) => ({
        url: `${base(target)}/${fileId}`,
        method: "PATCH",
        body: { fileName },
      }),
      invalidatesTags: (_result, _error, target) => afterWrite(target),
    }),
    deleteFile: builder.mutation<
      { id: string },
      FileTarget & { fileId: string }
    >({
      query: ({ fileId, ...target }) => ({
        url: `${base(target)}/${fileId}`,
        method: "DELETE",
        body: {},
      }),
      invalidatesTags: (_result, _error, target) => afterWrite(target),
    }),
    /**
     * A mutation so nothing is cached: it returns an object URL for the file. Use it with
     * `initiate(arg, { track: false })` and revoke the URL when done.
     */
    openFile: builder.mutation<string, FileTarget & { fileId: string }>({
      query: ({ fileId, ...target }) => ({
        url: `${base(target)}/${fileId}/file`,
        method: "GET",
        responseHandler: fileResponseHandler,
        cache: "no-store",
      }),
    }),
  }),
});

export const {
  useListFilesQuery,
  useRenameFileMutation,
  useDeleteFileMutation,
} = attachmentsApi;
