import { baseApi } from "@/store/api/baseApi";
import type {
  LeadAttachment,
  Paginated,
  UploadLeadAttachmentRequest,
} from "@/types";

const filesTag = (leadId: string) =>
  ({ type: "Attachment", id: `LEAD:${leadId}` }) as const;
const historyTag = (leadId: string) =>
  ({ type: "Lead", id: `HISTORY:${leadId}` }) as const;

/**
 * A file answer is not the `{ success, data }` envelope, so it is read here: a good answer
 * becomes an object URL (a string, never a Blob, so the store holds nothing heavy) and an error
 * keeps its JSON envelope. The caller revokes the URL.
 */
async function fileResponseHandler(response: Response): Promise<unknown> {
  if (response.ok) {
    return { success: true, data: URL.createObjectURL(await response.blob()) };
  }
  return response.json();
}

export const leadAttachmentsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listLeadAttachments: builder.query<Paginated<LeadAttachment>, string>({
      query: (leadId) => `/leads/${leadId}/attachments`,
      providesTags: (_result, _error, leadId) => [filesTag(leadId)],
    }),
    /**
     * The body is a `FormData` and no Content-Type is set, so the browser adds the boundary.
     * Start it with `initiate(arg, { track: false })`: a `File` is not serializable, so it must
     * not sit in the mutation state.
     */
    uploadLeadAttachment: builder.mutation<
      LeadAttachment,
      UploadLeadAttachmentRequest
    >({
      query: ({ leadId, file }) => {
        const body = new FormData();
        body.append("file", file);
        return {
          url: `/leads/${leadId}/attachments`,
          method: "POST",
          body,
        };
      },
      invalidatesTags: (_result, _error, { leadId }) => [
        filesTag(leadId),
        historyTag(leadId),
      ],
    }),
    deleteLeadAttachment: builder.mutation<
      { id: string },
      { leadId: string; id: string }
    >({
      query: ({ leadId, id }) => ({
        url: `/leads/${leadId}/attachments/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: (_result, _error, { leadId }) => [
        filesTag(leadId),
        historyTag(leadId),
      ],
    }),
    /**
     * A mutation so nothing is cached: it returns an object URL for the file. Use it with
     * `initiate(arg, { track: false })` and revoke the URL when done.
     */
    openLeadAttachment: builder.mutation<
      string,
      { leadId: string; id: string }
    >({
      query: ({ leadId, id }) => ({
        url: `/leads/${leadId}/attachments/${id}/file`,
        method: "GET",
        responseHandler: fileResponseHandler,
        cache: "no-store",
      }),
    }),
  }),
});

export const { useListLeadAttachmentsQuery, useDeleteLeadAttachmentMutation } =
  leadAttachmentsApi;
